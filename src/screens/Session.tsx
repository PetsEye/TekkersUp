import { useEffect, useRef, useState, type MouseEvent } from 'react';
import { Volume2, VolumeX } from 'lucide-react';
import type { NormalizedLandmark, ObjectDetector, PoseLandmarker } from '@mediapipe/tasks-vision';
import { buildSession, liveValue, measureFrame, RepDetector, type FrameMetrics, type RepResult, type Side, type SessionRecord } from '../lib/analyzer';
import type { Drill } from '../lib/drills';
import { createBallDetector, createPoseLandmarker } from '../lib/pose';
import { goalFromPosts, ShotTracker, type Goal, type Shot } from '../lib/ball';
import type { Point } from '../lib/geometry';
import { repCue, speak, stopSpeaking } from '../lib/voice';
import { checkFraming, type Framing } from '../lib/framing';
import { keepKeyReplays, poseFrame, REPLAY_FRAME_MS, REPLAY_POST_MS, REPLAY_PRE_FRAMES } from '../lib/replay';

const BONES: [number, number][] = [
  [11, 12], [11, 23], [12, 24], [23, 24], [23, 25], [25, 27], [24, 26], [26, 28],
  [11, 13], [13, 15], [12, 14], [14, 16],
];
const NEON = '#c6ff3d';
const WARN = '#ff5d5d';
const SHOT_MATCH_MS = 3000;
const COUNTDOWN_S = 3;
/** An open set ends by itself this long after the last rep, so the player never has to walk back to the phone. */
const IDLE_END_MS = 20_000;
/** A set with no reps at all is stopped after this long. */
const NO_REP_STOP_MS = 60_000;
const REP_TARGETS = [0, 5, 10, 20];

interface Props {
  drill: Drill;
  side: Side;
  playerName?: string;
  shotTarget?: number;
  /** Solo sets: reps per set chosen by the player (0 = open). Ignored when shotTarget is set. */
  repTarget?: number;
  onRepTargetChange?: (target: number) => void;
  voice: boolean;
  onVoiceChange: (on: boolean) => void;
  onFinish: (session: SessionRecord) => void;
  onExit: () => void;
}

function drawSkeleton(ctx: CanvasRenderingContext2D, lm: NormalizedLandmark[], w: number, h: number) {
  ctx.lineWidth = Math.max(2, w / 240);
  ctx.strokeStyle = NEON;
  ctx.fillStyle = NEON;
  const visible = (p: NormalizedLandmark | undefined) => !!p && (p.visibility ?? 0) >= 0.5;
  for (const [a, b] of BONES) {
    const p = lm[a];
    const q = lm[b];
    if (!visible(p) || !visible(q)) continue;
    ctx.beginPath();
    ctx.moveTo(p.x * w, p.y * h);
    ctx.lineTo(q.x * w, q.y * h);
    ctx.stroke();
  }
  for (const p of lm) {
    if (!visible(p)) continue;
    ctx.beginPath();
    ctx.arc(p.x * w, p.y * h, Math.max(3, w / 200), 0, Math.PI * 2);
    ctx.fill();
  }
}

function drawGoal(ctx: CanvasRenderingContext2D, goal: Goal, w: number) {
  ctx.save();
  ctx.strokeStyle = NEON;
  ctx.lineWidth = Math.max(2, w / 240);
  ctx.setLineDash([8, 6]);
  ctx.strokeRect(goal.left.x, goal.top, goal.right.x - goal.left.x, goal.ground - goal.top);
  ctx.restore();
}

function drawBall(ctx: CanvasRenderingContext2D, box: { originX: number; originY: number; width: number; height: number }, w: number) {
  ctx.save();
  ctx.strokeStyle = '#ffffff';
  ctx.lineWidth = Math.max(2, w / 240);
  ctx.strokeRect(box.originX, box.originY, box.width, box.height);
  ctx.restore();
}

export function SessionScreen({
  drill,
  side,
  playerName,
  shotTarget,
  repTarget = 0,
  onRepTargetChange,
  voice,
  onVoiceChange,
  onFinish,
  onExit,
}: Props) {
  const target = shotTarget ?? (repTarget > 0 ? repTarget : undefined);
  const targetRef = useRef(target);
  targetRef.current = target;
  const lastActivityRef = useRef(0);
  const ringRef = useRef<number[][]>([]);
  const captureRef = useRef<{ index: number; frames: number[][]; until: number } | null>(null);
  const lastFrameAtRef = useRef(0);
  const voiceRef = useRef(voice);
  voiceRef.current = voice;
  const finishRef = useRef(onFinish);
  finishRef.current = onFinish;
  const videoRef = useRef<HTMLVideoElement>(null);
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const detectorRef = useRef<RepDetector | null>(null);
  const recordingRef = useRef(false);
  const repsRef = useRef<RepResult[]>([]);
  const startedRef = useRef(0);
  const goalRef = useRef<Goal | null>(null);
  const trackerRef = useRef<ShotTracker | null>(null);
  const pendingShotsRef = useRef<Shot[]>([]);

  const [status, setStatus] = useState<'loading' | 'ready' | 'error'>('loading');
  const [error, setError] = useState('');
  const [recording, setRecording] = useState(false);
  const [live, setLive] = useState<FrameMetrics | null>(null);
  const [reps, setReps] = useState<RepResult[]>([]);
  const [notice, setNotice] = useState('');
  const [goal, setGoal] = useState<Goal | null>(null);
  const [calibrating, setCalibrating] = useState(false);
  const [posts, setPosts] = useState<Point[]>([]);
  const [countdown, setCountdown] = useState<number | null>(null);
  const [framing, setFraming] = useState<Framing | null>(null);

  /** Attaches the replay being captured to its rep. */
  const flushCapture = () => {
    const cap = captureRef.current;
    if (!cap) return;
    captureRef.current = null;
    repsRef.current = repsRef.current.map((r) => (r.index === cap.index ? { ...r, frames: cap.frames } : r));
  };

  const finishSet = (spokenPrefix = '') => {
    recordingRef.current = false;
    setRecording(false);
    flushCapture();
    speak(`${spokenPrefix}Set complete.`, voiceRef.current);
    finishRef.current({
      ...buildSession(drill, side, startedRef.current, keepKeyReplays(repsRef.current)),
      playerName,
    });
  };
  const finishSetRef = useRef(finishSet);
  finishSetRef.current = finishSet;

  const attachShots = () => {
    let current = repsRef.current;
    let changed = false;
    pendingShotsRef.current = pendingShotsRef.current.filter((shot) => {
      const idx = current.findIndex((r) => !r.shot && Math.abs((r.t ?? 0) - shot.t) <= SHOT_MATCH_MS);
      if (idx < 0) return true;
      current = current.map((r, i) =>
        i === idx ? { ...r, shot: { speedKmh: shot.speedKmh, onTarget: shot.onTarget } } : r,
      );
      changed = true;
      return false;
    });
    if (changed) {
      repsRef.current = current;
      setReps(current);
    }
  };

  useEffect(() => {
    let stopped = false;
    let raf = 0;
    let stream: MediaStream | null = null;
    let landmarker: PoseLandmarker | null = null;
    let ball: ObjectDetector | null = null;
    let lastVideoTime = -1;
    let lastUiUpdate = 0;

    const detector = new RepDetector(drill);
    detectorRef.current = detector;

    const loop = () => {
      if (stopped) return;
      const video = videoRef.current;
      const canvas = canvasRef.current;
      if (video && canvas && landmarker && video.readyState >= 2 && video.currentTime !== lastVideoTime) {
        lastVideoTime = video.currentTime;
        if (canvas.width !== video.videoWidth) {
          canvas.width = video.videoWidth;
          canvas.height = video.videoHeight;
        }
        const result = landmarker.detectForVideo(video, performance.now());
        const lm = result.landmarks[0];
        const ctx = canvas.getContext('2d');
        if (ctx) {
          ctx.clearRect(0, 0, canvas.width, canvas.height);
          if (lm) drawSkeleton(ctx, lm, canvas.width, canvas.height);
          if (goalRef.current) drawGoal(ctx, goalRef.current, canvas.width);
        }

        const aspect = video.videoWidth / video.videoHeight;
        const metrics = lm ? measureFrame(lm, side, aspect) : null;

        const frameNow = performance.now();
        if (recordingRef.current) {
          // Replay: keep a short rolling window of skeleton frames, and extend it a little past each strike.
          if (lm && frameNow - lastFrameAtRef.current >= REPLAY_FRAME_MS) {
            lastFrameAtRef.current = frameNow;
            const frame = poseFrame(lm, aspect);
            ringRef.current.push(frame);
            if (ringRef.current.length > REPLAY_PRE_FRAMES) ringRef.current.shift();
            captureRef.current?.frames.push(frame);
          }
          if (captureRef.current && frameNow >= captureRef.current.until) flushCapture();

          const rep = detector.push(metrics);
          if (rep) {
            flushCapture();
            repsRef.current = [...repsRef.current, { ...rep, t: frameNow }];
            setReps(repsRef.current);
            captureRef.current = { index: rep.index, frames: [...ringRef.current], until: frameNow + REPLAY_POST_MS };
            lastActivityRef.current = frameNow;
            attachShots();

            const goalReps = targetRef.current;
            const left = goalReps ? goalReps - repsRef.current.length : null;
            const cue = repCue(rep, drill);
            if (left !== null && left <= 0) finishSetRef.current(`${cue} `);
            else speak(left === 1 ? `${cue} Last one.` : cue, voiceRef.current);
          }
        }

        if (ball && ctx && goalRef.current && trackerRef.current) {
          const detections = ball.detectForVideo(video, performance.now()).detections;
          const top = [...detections].sort((x, y) => (y.categories[0]?.score ?? 0) - (x.categories[0]?.score ?? 0))[0];
          const box = top?.boundingBox;
          if (box) drawBall(ctx, box, canvas.width);
          const center = box ? { x: box.originX + box.width / 2, y: box.originY + box.height / 2 } : null;
          const shot = trackerRef.current.push(center, performance.now());
          if (shot && recordingRef.current) {
            pendingShotsRef.current.push(shot);
            attachShots();
          }
        }

        // Open solo sets end on their own once the player stops, so nobody has to walk back to the phone.
        if (recordingRef.current && !shotTarget) {
          const idle = frameNow - lastActivityRef.current;
          if (repsRef.current.length > 0 && idle > IDLE_END_MS) {
            finishSetRef.current();
          } else if (repsRef.current.length === 0 && idle > NO_REP_STOP_MS) {
            recordingRef.current = false;
            setRecording(false);
            setNotice('No reps detected, so the set was stopped. Check framing and try again.');
            speak('No reps detected. Set stopped.', voiceRef.current);
          }
        }

        const now = performance.now();
        if (now - lastUiUpdate > 120) {
          lastUiUpdate = now;
          setLive(metrics);
          if (!recordingRef.current) setFraming(checkFraming(lm, aspect));
        }
      }
      raf = requestAnimationFrame(loop);
    };

    (async () => {
      try {
        stream = await navigator.mediaDevices.getUserMedia({
          video: { facingMode: { ideal: 'environment' }, width: { ideal: 1280 }, height: { ideal: 720 } },
          audio: false,
        });
        if (stopped) {
          stream.getTracks().forEach((t) => t.stop());
          return;
        }
        const video = videoRef.current;
        if (!video) return;
        video.srcObject = stream;
        await video.play();
        landmarker = await createPoseLandmarker();
        if (drill.tracksBall) ball = await createBallDetector();
        if (stopped) {
          landmarker?.close();
          ball?.close();
          return;
        }
        setStatus('ready');
        raf = requestAnimationFrame(loop);
      } catch (e) {
        if (!stopped) {
          const name = e instanceof Error ? e.name : '';
          setError(
            name === 'NotAllowedError'
              ? 'Camera access is blocked.'
              : name === 'NotFoundError'
                ? 'No camera found on this device.'
                : e instanceof Error
                  ? e.message
                  : 'Could not start the camera.',
          );
          setStatus('error');
        }
      }
    })();

    return () => {
      stopped = true;
      stopSpeaking();
      cancelAnimationFrame(raf);
      stream?.getTracks().forEach((t) => t.stop());
      landmarker?.close();
      ball?.close();
      landmarker = null;
      ball = null;
    };
  }, [drill, side, playerName, shotTarget]);

  const onVideoTap = (e: MouseEvent<HTMLDivElement>) => {
    const video = videoRef.current;
    if (!calibrating || !video || !video.videoWidth) return;
    const rect = e.currentTarget.getBoundingClientRect();
    const scale = Math.max(rect.width / video.videoWidth, rect.height / video.videoHeight);
    const x = (e.clientX - rect.left - (rect.width - video.videoWidth * scale) / 2) / scale;
    const y = (e.clientY - rect.top - (rect.height - video.videoHeight * scale) / 2) / scale;
    const next = [...posts, { x, y }];
    if (next.length < 2) {
      setPosts(next);
      return;
    }
    const g = goalFromPosts(next[0], next[1]);
    goalRef.current = g;
    trackerRef.current = new ShotTracker(g);
    setGoal(g);
    setPosts([]);
    setCalibrating(false);
  };

  const beginRecording = () => {
    repsRef.current = [];
    setReps([]);
    setNotice('');
    pendingShotsRef.current = [];
    trackerRef.current = goalRef.current ? new ShotTracker(goalRef.current) : null;
    detectorRef.current?.reset();
    ringRef.current = [];
    captureRef.current = null;
    lastActivityRef.current = performance.now();
    startedRef.current = Date.now();
    recordingRef.current = true;
    setRecording(true);
  };

  // Countdown gives the player time to walk from the phone to the ball.
  useEffect(() => {
    if (countdown === null) return;
    if (countdown === 0) {
      setCountdown(null);
      speak('Go.', voiceRef.current);
      beginRecording();
      return;
    }
    speak(String(countdown), voiceRef.current);
    const id = window.setTimeout(() => setCountdown((c) => (c === null ? null : c - 1)), 1000);
    return () => window.clearTimeout(id);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [countdown]);

  const toggleSet = () => {
    if (countdown !== null) {
      setCountdown(null);
      return;
    }
    if (!recording) {
      setNotice('');
      setCalibrating(false);
      setPosts([]);
      setCountdown(COUNTDOWN_S);
      return;
    }
    if (repsRef.current.length === 0) {
      recordingRef.current = false;
      setRecording(false);
      setNotice('No reps detected. Check framing and try again.');
      return;
    }
    finishSet();
  };

  const exit = () => {
    if (recording && repsRef.current.length > 0 && !window.confirm('Leave now? This set will not be saved.')) return;
    onExit();
  };

  const lastRep = reps[reps.length - 1];
  const lastShot = [...reps].reverse().find((r) => r.shot)?.shot;

  return (
    <>
      <div className="session-top">
        <button className="btn ghost small" onClick={exit}>
          ← Exit
        </button>
        <span className="session-top-right">
          <span className="eyebrow">
            {drill.name} / {side === 'right' ? 'Right' : 'Left'} foot
          </span>
          <button
            className={`voice-toggle${voice ? ' on' : ''}`}
            onClick={() => {
              if (voice) stopSpeaking();
              onVoiceChange(!voice);
            }}
            aria-pressed={voice}
            aria-label={voice ? 'Mute spoken cues' : 'Turn on spoken cues'}
          >
            {voice ? <Volume2 size={16} /> : <VolumeX size={16} />}
          </button>
        </span>
      </div>

      <div className="video-wrap" onClick={onVideoTap}>
        <video ref={videoRef} playsInline muted />
        <canvas ref={canvasRef} className="overlay" />
        {status === 'loading' && <div className="overlay-msg">Starting camera and pose model…</div>}
        {status === 'error' && (
          <div className="overlay-msg">
            <div>
              {error}
              <p className="overlay-sub">Check that camera access is allowed for this site, then reload.</p>
            </div>
          </div>
        )}
        {status === 'ready' && !live && countdown === null && (
          <div className="overlay-msg small">Step back. Full body in frame.</div>
        )}
        {countdown !== null && countdown > 0 && (
          <div className="countdown" aria-live="assertive">
            <strong key={countdown}>{countdown}</strong>
            <span>Get set</span>
          </div>
        )}
        {status === 'ready' && live && !recording && countdown === null && (
          <span className="ready-pill">● Tracking</span>
        )}
        {recording && (
          <span className="rec-pill">
            ● REC · {reps.length}
            {target ? ` / ${target}` : ''} reps
          </span>
        )}
      </div>

      {status === 'ready' && !recording && countdown === null && framing && (
        <div className="framing" aria-label="Camera setup check">
          <span className={framing.body ? 'ok' : 'bad'}>{framing.body ? 'Whole body in frame' : 'Get your whole body in frame'}</span>
          {framing.body && (
            <>
              <span className={framing.sideOn ? 'ok' : 'bad'}>{framing.sideOn ? 'Side-on' : 'Turn side-on to the camera'}</span>
              <span className={framing.distance === 'ok' ? 'ok' : 'bad'}>
                {framing.distance === 'ok' ? 'Good distance' : framing.distance === 'close' ? 'Step back' : 'Come closer'}
              </span>
            </>
          )}
        </div>
      )}

      {drill.tracksBall && (
        <div className="goal-bar">
          <span className="goal-status">
            {calibrating
              ? posts.length === 0
                ? 'Tap the base of the left post.'
                : 'Now tap the base of the right post.'
              : goal
                ? 'Goal set. Shot speed and accuracy are measured.'
                : 'Set the goal to measure shot speed and accuracy.'}
          </span>
          <button
            className="btn ghost small"
            disabled={status !== 'ready' || recording || countdown !== null}
            onClick={() => {
              setCalibrating((c) => !c);
              setPosts([]);
            }}
          >
            {calibrating ? 'Cancel' : goal ? 'Reset goal' : 'Set goal'}
          </button>
        </div>
      )}

      <div className="live-grid">
        {drill.metrics.map((t) => {
          const v = live ? liveValue(live, t.key) : null;
          const ok = v !== null && v >= t.min && v <= t.max;
          return (
            <div className={`live-cell${v === null ? '' : ok ? ' ok' : ' bad'}`} key={t.key}>
              <span>{t.label}</span>
              <strong>
                {v === null ? '--' : v.toFixed(t.decimals)}
                {v === null ? '' : t.unit}
              </strong>
              <span className="mono">
                target {t.min}–{t.max}
                {t.unit}
              </span>
            </div>
          );
        })}
      </div>

      {lastRep && (
        <p className="hint" style={{ color: lastRep.score >= 75 ? NEON : WARN }}>
          Last rep #{lastRep.index}: {lastRep.score}/100
        </p>
      )}
      {lastShot && (
        <p className="hint" style={{ color: lastShot.onTarget ? NEON : WARN }}>
          Last shot: {Math.round(lastShot.speedKmh)} km/h, {lastShot.onTarget ? 'on target' : 'off target'}
        </p>
      )}
      {notice && (
        <p className="hint" style={{ color: WARN }}>
          {notice}
        </p>
      )}

      {!shotTarget && onRepTargetChange && !recording && countdown === null && (
        <div className="target-row">
          <span className="eyebrow">Reps this set</span>
          <div className="chips" role="radiogroup" aria-label="Reps this set">
            {REP_TARGETS.map((n) => (
              <button
                key={n}
                role="radio"
                aria-checked={repTarget === n}
                className={`chip${repTarget === n ? ' active' : ''}`}
                onClick={() => onRepTargetChange(n)}
              >
                {n === 0 ? 'Open' : n}
              </button>
            ))}
          </div>
        </div>
      )}

      <div className="controls">
        <button
          className={`btn block ${recording || countdown !== null ? 'danger' : 'primary'}`}
          disabled={status !== 'ready' || calibrating}
          onClick={toggleSet}
        >
          {countdown !== null ? 'Cancel' : recording ? (target ? 'Stop early' : 'End set') : reps.length ? 'Start new set' : 'Start set'}
        </button>
      </div>

      {!recording && countdown === null && reps.length === 0 && (
        <details className="setup-tips" open={!live}>
          <summary>Setup checklist</summary>
          <ul className="cues">
            <li>Phone 2–3 m away, waist height, side-on to you.</li>
            <li>Whole body in frame, head to feet.</li>
            {drill.tracksBall && <li>Set the goal first if you want shot speed and accuracy.</li>}
            <li>After you tap Start, you get {COUNTDOWN_S} seconds to get set. Reps count on their own.</li>
            {!shotTarget && (
              <li>
                {target
                  ? `The set ends by itself after ${target} reps.`
                  : 'An open set ends by itself about 20 seconds after your last rep.'}
              </li>
            )}
          </ul>
        </details>
      )}
    </>
  );
}
