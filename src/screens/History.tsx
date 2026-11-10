import { useState } from 'react';
import { ChevronRight } from 'lucide-react';
import { DRILLS, getDrill } from '../lib/drills';
import { relativeDay } from '../lib/progress';
import type { SessionRecord } from '../lib/analyzer';

interface Props {
  sessions: SessionRecord[];
  onOpen: (sessionId: string) => void;
  onStart: () => void;
}

/** Sparkline of one metric's session averages, oldest to newest, over a band showing the target range. */
function MetricTrend({ values, min, max }: { values: number[]; min: number; max: number }) {
  const W = 132;
  const H = 40;
  const lo = Math.min(min, ...values);
  const hi = Math.max(max, ...values);
  const span = hi - lo || 1;
  const y = (v: number) => H - 4 - ((v - lo) / span) * (H - 8);
  const x = (i: number) => (values.length === 1 ? W / 2 : 4 + (i / (values.length - 1)) * (W - 8));
  const last = values[values.length - 1];
  const ok = last >= min && last <= max;
  return (
    <svg className="trend" viewBox={`0 0 ${W} ${H}`} width={W} height={H} aria-hidden="true">
      <rect x="0" y={y(max)} width={W} height={Math.max(2, y(min) - y(max))} className="trend-band" />
      {values.length > 1 && (
        <polyline points={values.map((v, i) => `${x(i)},${y(v)}`).join(' ')} className="trend-line" />
      )}
      <circle cx={x(values.length - 1)} cy={y(last)} r="3.5" className={ok ? 'trend-dot ok' : 'trend-dot bad'} />
    </svg>
  );
}

export function HistoryScreen({ sessions, onOpen, onStart }: Props) {
  const [filter, setFilter] = useState<string>('all');
  const shown = filter === 'all' ? sessions : sessions.filter((s) => s.drillId === filter);
  const recent = shown.slice(0, 12).reverse();

  return (
    <>
      <header className="page-head">
        <span className="eyebrow">Log / History</span>
        <h1>
          Session
          <br />
          Log
        </h1>
      </header>

      {sessions.length === 0 ? (
        <div className="welcome-card">
          <span className="eyebrow accent-text">Nothing logged yet</span>
          <p>Every set you finish is saved here with its score, so you can watch your technique improve.</p>
          <button className="btn primary block" style={{ marginTop: 14 }} onClick={onStart}>
            Pick a drill
          </button>
        </div>
      ) : (
        <>
          <div className="chips" role="tablist" aria-label="Filter by drill">
            {[{ id: 'all', name: 'All' }, ...DRILLS].map((d) => (
              <button
                key={d.id}
                role="tab"
                aria-selected={filter === d.id}
                className={`chip${filter === d.id ? ' active' : ''}`}
                onClick={() => setFilter(d.id)}
              >
                {d.name}
              </button>
            ))}
          </div>

          {recent.length > 0 && (
            <>
              <div className="section-head">
                <span>Progress</span>
                <span className="mono">last {recent.length}</span>
              </div>
              <div className="chart">
                {recent.map((s) => (
                  <div className="bar-col" key={s.id} title={`${getDrill(s.drillId).name}: ${s.score}`}>
                    <span className="bar-val mono">{s.score}</span>
                    <div className="bar-wrap">
                      <div className="bar" style={{ height: `${Math.max(3, s.score)}%` }} />
                    </div>
                  </div>
                ))}
              </div>
            </>
          )}

          {filter !== 'all' && recent.some((s) => s.reps.length > 0) && (
            <>
              <div className="section-head">
                <span>Technique trends</span>
                <span className="mono">avg per set</span>
              </div>
              {getDrill(filter).metrics.map((m) => {
                const values = recent
                  .filter((s) => s.reps.length > 0)
                  .flatMap((s) => {
                    const hit = s.summaries.find((x) => x.key === m.key);
                    return hit ? [hit.avg] : [];
                  });
                if (values.length === 0) return null;
                const last = values[values.length - 1];
                const ok = last >= m.min && last <= m.max;
                return (
                  <div className="trend-row" key={m.key}>
                    <div>
                      <span className="trend-label">{m.label}</span>
                      <span className="mono row-meta">
                        target {m.min}–{m.max}
                        {m.unit}
                      </span>
                    </div>
                    <MetricTrend values={values} min={m.min} max={m.max} />
                    <strong className="mono" style={{ color: ok ? 'var(--neon)' : 'var(--warn)' }}>
                      {last.toFixed(m.decimals)}
                      {m.unit}
                    </strong>
                  </div>
                );
              })}
              <p className="hint">The shaded band is the target range. The dot is your latest set.</p>
            </>
          )}

          <div className="section-head">
            <span>Sessions</span>
            <span className="mono">{shown.length}</span>
          </div>
          {shown.length === 0 && <p className="empty">No sessions for this drill yet.</p>}

          {shown.map((s) => (
            <button className="list-row" key={s.id} onClick={() => onOpen(s.id)}>
              <span className="row-main">
                <span className="eyebrow accent-text">
                  {getDrill(s.drillId).name}
                  {s.playerName ? ` / ${s.playerName}` : ''}
                </span>
                <span className="mono row-meta">
                  {relativeDay(s.startedAt)},{' '}
                  {new Date(s.startedAt).toLocaleTimeString(undefined, { hour: 'numeric', minute: '2-digit' })} /{' '}
                  {s.reps.length} reps / {s.side === 'right' ? 'R' : 'L'} foot
                </span>
              </span>
              <strong className="mono accent-text row-score">{s.score}</strong>
              <ChevronRight size={18} className="row-chevron" aria-hidden="true" />
            </button>
          ))}
        </>
      )}
    </>
  );
}
