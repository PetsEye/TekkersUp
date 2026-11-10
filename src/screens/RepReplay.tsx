import { useEffect, useRef, useState } from 'react';
import { Pause, Play } from 'lucide-react';
import type { RepResult } from '../lib/analyzer';
import { keyReplays, REPLAY_BONES, REPLAY_FRAME_MS, REPLAY_JOINTS } from '../lib/replay';

const SIZE = 320;
const PAD = 26;
/** Hold the last frame for a beat before looping. */
const HOLD_FRAMES = 8;

function bounds(frames: number[][]) {
  let minX = Infinity;
  let minY = Infinity;
  let maxX = -Infinity;
  let maxY = -Infinity;
  for (const f of frames) {
    for (let i = 0; i < f.length; i += 2) {
      if (f[i] < 0) continue;
      minX = Math.min(minX, f[i]);
      maxX = Math.max(maxX, f[i]);
      minY = Math.min(minY, f[i + 1]);
      maxY = Math.max(maxY, f[i + 1]);
    }
  }
  return { minX, minY, maxX, maxY };
}

function draw(canvas: HTMLCanvasElement, frames: number[][], frameIndex: number, color: string) {
  const ctx = canvas.getContext('2d');
  if (!ctx) return;
  const b = bounds(frames);
  const scale = (SIZE - PAD * 2) / Math.max(b.maxX - b.minX, b.maxY - b.minY, 0.01);
  const ox = (SIZE - (b.maxX - b.minX) * scale) / 2 - b.minX * scale;
  const oy = (SIZE - (b.maxY - b.minY) * scale) / 2 - b.minY * scale;
  const f = frames[Math.min(frameIndex, frames.length - 1)];
  const at = (joint: number) => {
    const i = REPLAY_JOINTS.indexOf(joint) * 2;
    return f[i] < 0 ? null : { x: f[i] * scale + ox, y: f[i + 1] * scale + oy };
  };

  ctx.clearRect(0, 0, SIZE, SIZE);
  // Ground line under the lowest point of the whole clip.
  ctx.strokeStyle = '#3a3a3a';
  ctx.lineWidth = 2;
  ctx.beginPath();
  ctx.moveTo(PAD / 2, b.maxY * scale + oy + 8);
  ctx.lineTo(SIZE - PAD / 2, b.maxY * scale + oy + 8);
  ctx.stroke();

  ctx.strokeStyle = color;
  ctx.fillStyle = color;
  ctx.lineWidth = 5;
  ctx.lineCap = 'round';
  for (const [a, c] of REPLAY_BONES) {
    const p = at(a);
    const q = at(c);
    if (!p || !q) continue;
    ctx.beginPath();
    ctx.moveTo(p.x, p.y);
    ctx.lineTo(q.x, q.y);
    ctx.stroke();
  }
  for (const j of REPLAY_JOINTS) {
    const p = at(j);
    if (!p) continue;
    ctx.beginPath();
    ctx.arc(p.x, p.y, 6, 0, Math.PI * 2);
    ctx.fill();
  }
}

function Clip({ rep, label, color, playing, tick }: { rep: RepResult; label: string; color: string; playing: boolean; tick: number }) {
  const ref = useRef<HTMLCanvasElement>(null);
  const frames = rep.frames ?? [];
  useEffect(() => {
    if (!ref.current || frames.length === 0) return;
    draw(ref.current, frames, tick % (frames.length + HOLD_FRAMES), color);
  }, [tick, frames, color, playing]);

  return (
    <figure className="replay-clip">
      <canvas ref={ref} width={SIZE} height={SIZE} aria-label={`${label}: skeleton replay of rep ${rep.index}`} />
      <figcaption>
        <span className="eyebrow">{label}</span>
        <strong className="mono" style={{ color }}>
          #{rep.index} · {rep.score}
        </strong>
      </figcaption>
    </figure>
  );
}

/** Looping skeleton replays of the best and weakest rep, side by side. */
export function RepReplay({ reps }: { reps: RepResult[] }) {
  const pair = keyReplays(reps);
  const [playing, setPlaying] = useState(true);
  const [tick, setTick] = useState(0);

  useEffect(() => {
    if (!playing) return;
    const id = window.setInterval(() => setTick((t) => t + 1), REPLAY_FRAME_MS);
    return () => window.clearInterval(id);
  }, [playing]);

  if (!pair) return null;

  return (
    <>
      <div className="section-head" style={{ marginTop: 24 }}>
        <span>Replay</span>
        <button className="foot-toggle" onClick={() => setPlaying((p) => !p)} aria-label={playing ? 'Pause replay' : 'Play replay'}>
          {playing ? <Pause size={14} /> : <Play size={14} />} {playing ? 'Pause' : 'Play'}
        </button>
      </div>
      <div className={`replay${pair.worst ? '' : ' single'}`}>
        <Clip rep={pair.best} label={pair.worst ? 'Best rep' : 'Your rep'} color="#c6ff3d" playing={playing} tick={tick} />
        {pair.worst && <Clip rep={pair.worst} label="Needs work" color="#ff5d5d" playing={playing} tick={tick} />}
      </div>
      <p className="hint">Skeleton only. No video is saved.</p>
    </>
  );
}
