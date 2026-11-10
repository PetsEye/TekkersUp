import { useEffect, useState } from 'react';

// Sessions with a coach request in flight. Module-level so a remount (or React StrictMode) doesn't pay twice.
const pending = new Map<string, Promise<CoachNote>>();
import { Share2, Sparkles, Trophy } from 'lucide-react';
import { getDrill } from '../lib/drills';
import { personalBests, previousSession } from '../lib/progress';
import { fetchCoachNote } from '../lib/coach';
import { RepReplay } from './RepReplay';
import { shareCard } from '../lib/shareCard';
import { speak, stopSpeaking } from '../lib/voice';
import type { CoachNote, SessionRecord } from '../lib/analyzer';

interface Props {
  session: SessionRecord;
  sessions: SessionRecord[];
  backLabel: string;
  onBack: () => void;
  onRetry: () => void;
  onDelete: () => void;
  onCoach: (note: CoachNote) => void;
  /** Read the coach note aloud when it arrives: on for a set that just finished, with spoken cues enabled. */
  announceCoach?: boolean;
}

function CoachCard({
  session,
  sessions,
  onCoach,
  announce,
}: {
  session: SessionRecord;
  sessions: SessionRecord[];
  onCoach: (note: CoachNote) => void;
  announce: boolean;
}) {
  const [state, setState] = useState<'idle' | 'loading' | 'error'>('idle');
  const [error, setError] = useState('');
  const note = session.coach;

  const load = () => {
    setState('loading');
    let request = pending.get(session.id);
    if (!request) {
      request = fetchCoachNote(session, sessions).finally(() => pending.delete(session.id));
      pending.set(session.id, request);
    }
    request
      .then((n) => {
        onCoach(n);
        setState('idle');
        // The player is still out by the ball: tell them the next cue without a walk to the phone.
        if (announce) speak(`Coach says: ${n.headline}. ${n.focus} Next set: ${n.nextSet}`, true);
      })
      .catch((e: unknown) => {
        setError(e instanceof Error ? e.message : 'Coach unavailable');
        setState('error');
      });
  };

  // Generate once per session; the note is saved with it afterwards.
  useEffect(() => {
    if (!note && session.reps.length > 0) load();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [session.id]);

  // Stop talking if the player leaves the report.
  useEffect(() => () => stopSpeaking(), []);

  if (session.reps.length === 0) return null;

  return (
    <section className="coach-card" aria-live="polite">
      <span className="eyebrow accent-text">
        <Sparkles size={12} /> AI coach
      </span>
      {note ? (
        <>
          <h3>{note.headline}</h3>
          <p className="coach-focus">{note.focus}</p>
          <p>{note.why}</p>
          <p className="coach-next">
            <strong>Next set:</strong> {note.nextSet}
          </p>
        </>
      ) : state === 'error' ? (
        <>
          <p>{error}. The pointers below still apply.</p>
          <button className="btn ghost small" style={{ marginTop: 10 }} onClick={load}>
            Try again
          </button>
        </>
      ) : (
        <div className="coach-loading">
          <span />
          <span />
          <span />
          <p>Reading your set…</p>
        </div>
      )}
    </section>
  );
}

function formatDuration(ms: number): string {
  const total = Math.max(0, Math.round(ms / 1000));
  return `${Math.floor(total / 60)}:${String(total % 60).padStart(2, '0')}`;
}

export function ReportScreen({ session, sessions, backLabel, onBack, onRetry, onDelete, onCoach, announceCoach = false }: Props) {
  const drill = getDrill(session.drillId);
  const shots = session.reps.flatMap((r) => (r.shot ? [r.shot] : []));
  const onTarget = shots.filter((s) => s.onTarget).length;
  const avgSpeed = shots.length ? shots.reduce((sum, s) => sum + s.speedKmh, 0) / shots.length : 0;
  const prev = previousSession(sessions, session);
  const delta = prev ? session.score - prev.score : null;
  const bests = personalBests(session, sessions);
  const [shareNote, setShareNote] = useState('');

  const share = async () => {
    const date = new Date(session.startedAt).toLocaleDateString(undefined, { day: 'numeric', month: 'short', year: 'numeric' });
    const stats = [
      { label: 'Reps', value: String(session.reps.length) },
      ...(shots.length ? [{ label: 'Top speed', value: `${Math.round(Math.max(...shots.map((s) => s.speedKmh)))} km/h` }] : []),
      ...(delta !== null ? [{ label: 'vs last', value: delta > 0 ? `+${delta}` : String(delta) }] : []),
    ];
    try {
      const result = await shareCard(
        {
          eyebrow: drill.category,
          title: drill.name,
          score: String(session.score),
          scoreLabel: 'Technique score / 100',
          stats,
          badges: bests,
          footer: date,
        },
        `tekkersup-${session.drillId}-${session.score}.png`,
      );
      setShareNote(result === 'downloaded' ? 'Image saved to your downloads.' : '');
    } catch {
      setShareNote('Could not create the image.');
    }
  };

  return (
    <>
      <div className="session-top">
        <button className="btn ghost small" onClick={onBack}>
          ← {backLabel}
        </button>
        <span className="eyebrow">
          Report / {new Date(session.startedAt).toLocaleDateString(undefined, { day: 'numeric', month: 'short' })}
        </span>
      </div>

      <span className="eyebrow accent-text">
        {drill.category} / {session.side === 'right' ? 'Right' : 'Left'} foot
        {session.playerName ? ` / ${session.playerName}` : ''}
      </span>
      <h1>{drill.name}</h1>

      <div className="stats" style={{ marginTop: 20 }}>
        <div className="accent">
          <span>Score</span>
          <strong>{session.score}</strong>
        </div>
        <div>
          <span>Reps</span>
          <strong>{session.reps.length}</strong>
        </div>
        <div>
          <span>Duration</span>
          <strong>{formatDuration(session.endedAt - session.startedAt)}</strong>
        </div>
      </div>

      {delta !== null && (
        <p className={`delta ${delta > 0 ? 'up' : delta < 0 ? 'down' : ''}`}>
          {delta > 0 ? `▲ ${delta}` : delta < 0 ? `▼ ${Math.abs(delta)}` : '='} vs your last {session.side}-foot {drill.name} ({prev!.score})
        </p>
      )}

      {bests.length > 0 && (
        <div className="pb-row" aria-label="Personal bests">
          {bests.map((b) => (
            <span className="pb" key={b}>
              <Trophy size={13} /> {b}
            </span>
          ))}
        </div>
      )}

      <CoachCard key={session.id} session={session} sessions={sessions} onCoach={onCoach} announce={announceCoach} />

      {session.reps.length === 0 ? (
        <p className="card">
          No reps were detected. Check that the full body is in frame and the striking leg is visible, then try again.
        </p>
      ) : (
        <>
          <div className="section-head">
            <span>Work on next</span>
          </div>
          {session.pointers.map((p) => (
            <p className="pointer" key={p}>
              {p}
            </p>
          ))}

          <div className="section-head" style={{ marginTop: 24 }}>
            <span>Metrics vs target</span>
          </div>
          <table className="metric-table">
            <thead>
              <tr>
                <th>Metric</th>
                <th>Avg</th>
                <th>Target</th>
                <th>In range</th>
              </tr>
            </thead>
            <tbody>
              {session.summaries.map((s) => {
                const ok = s.avg >= s.min && s.avg <= s.max;
                return (
                  <tr key={s.key}>
                    <td>{s.label}</td>
                    <td className="mono" style={{ color: ok ? 'var(--neon)' : 'var(--warn)' }}>
                      {s.avg.toFixed(s.decimals)}
                      {s.unit}
                    </td>
                    <td className="mono muted">
                      {s.min}–{s.max}
                      {s.unit}
                    </td>
                    <td className="mono">{s.inRangePct}%</td>
                  </tr>
                );
              })}
            </tbody>
          </table>

          <RepReplay reps={session.reps} />

          {shots.length > 0 && (
            <>
              <div className="section-head" style={{ marginTop: 24 }}>
                <span>Shots</span>
              </div>
              <table className="metric-table">
                <tbody>
                  <tr>
                    <td>On target</td>
                    <td className="mono accent-text">
                      {onTarget} of {shots.length}
                    </td>
                  </tr>
                  <tr>
                    <td>Average speed</td>
                    <td className="mono">{Math.round(avgSpeed)} km/h</td>
                  </tr>
                  <tr>
                    <td>Fastest shot</td>
                    <td className="mono">{Math.round(Math.max(...shots.map((s) => s.speedKmh)))} km/h</td>
                  </tr>
                </tbody>
              </table>
            </>
          )}

          <div className="section-head" style={{ marginTop: 24 }}>
            <span>Reps</span>
          </div>
          <div className="rep-row">
            {session.reps.map((r) => (
              <div className={`rep-chip${r.score >= 75 ? ' good' : ''}`} key={r.index}>
                <span>#{r.index}</span>
                <strong className="mono">{r.score}</strong>
                {r.shot && (
                  <span className="mono">
                    {Math.round(r.shot.speedKmh)} km/h {r.shot.onTarget ? 'on target' : 'off target'}
                  </span>
                )}
              </div>
            ))}
          </div>
        </>
      )}

      <div className="controls stack" style={{ marginTop: 28 }}>
        <button className="btn primary block" onClick={onRetry}>
          Train again
        </button>
        {session.reps.length > 0 && (
          <button className="btn ghost block" onClick={share}>
            <Share2 size={15} /> Share result
          </button>
        )}
        {shareNote && <p className="hint" style={{ margin: 0, textAlign: 'center' }}>{shareNote}</p>}
        <button className="btn ghost block" onClick={onBack}>
          {backLabel === 'Done' ? 'Done' : 'Back to log'}
        </button>
        <button
          className="btn link-danger"
          onClick={() => {
            if (window.confirm('Delete this session? This can’t be undone.')) onDelete();
          }}
        >
          Delete session
        </button>
      </div>
    </>
  );
}
