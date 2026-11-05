import { getDrill } from '../lib/drills';
import { previousSession } from '../lib/progress';
import type { SessionRecord } from '../lib/analyzer';

interface Props {
  session: SessionRecord;
  sessions: SessionRecord[];
  backLabel: string;
  onBack: () => void;
  onRetry: () => void;
  onDelete: () => void;
}

function formatDuration(ms: number): string {
  const total = Math.max(0, Math.round(ms / 1000));
  return `${Math.floor(total / 60)}:${String(total % 60).padStart(2, '0')}`;
}

export function ReportScreen({ session, sessions, backLabel, onBack, onRetry, onDelete }: Props) {
  const drill = getDrill(session.drillId);
  const shots = session.reps.flatMap((r) => (r.shot ? [r.shot] : []));
  const onTarget = shots.filter((s) => s.onTarget).length;
  const avgSpeed = shots.length ? shots.reduce((sum, s) => sum + s.speedKmh, 0) / shots.length : 0;
  const prev = previousSession(sessions, session);
  const delta = prev ? session.score - prev.score : null;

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
        {drill.category}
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
          {delta > 0 ? `▲ ${delta}` : delta < 0 ? `▼ ${Math.abs(delta)}` : '='} vs your last {drill.name} ({prev!.score})
        </p>
      )}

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
