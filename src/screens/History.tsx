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
                  {s.reps.length} reps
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
