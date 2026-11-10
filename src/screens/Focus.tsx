import { ArrowLeftRight, Play } from 'lucide-react';
import { DRILLS, getDrill, type Drill } from '../lib/drills';
import { mean } from '../lib/geometry';
import { drillProgress, footAverages, relativeDay, sessionsThisWeek, streakDays } from '../lib/progress';
import type { SessionRecord, Side } from '../lib/analyzer';
import { PlanCard } from './PlanCard';

interface Props {
  sessions: SessionRecord[];
  playerName: string;
  side: Side;
  weeklyGoal: number;
  /** Bumped when sync replaces the saved plan, so the card reloads it. */
  planVersion?: number;
  onSideChange: (side: Side) => void;
  onStart: (drillId: string) => void;
  onStartPlanned: (drillId: string, reps: number) => void;
  onOpenReport: (sessionId: string) => void;
  onBattle: () => void;
}

function Thumb({ index }: { index: number }) {
  return (
    <div className={`thumb thumb-${index % 2}`} aria-hidden="true">
      <span className="thumb-ring" />
    </div>
  );
}

function DrillRow({
  drill,
  index,
  sessions,
  side,
  onStart,
}: {
  drill: Drill;
  index: number;
  sessions: SessionRecord[];
  side: Side;
  onStart: (id: string) => void;
}) {
  const p = drillProgress(sessions, drill.id, side);
  const feet = footAverages(sessions, drill.id);
  const other: Side = side === 'right' ? 'left' : 'right';
  const gap = feet[side] !== null && feet[other] !== null ? feet[side]! - feet[other]! : null;
  return (
    <article className="drill-row">
      <Thumb index={index} />
      <div className="drill-info">
        <span className="eyebrow accent-text">{drill.category}</span>
        <h2>{drill.name}</h2>
        <div className="tags">
          {p.count === 0 ? (
            <span className="tag">New</span>
          ) : (
            <>
              <span className="tag solid">Best {p.best}</span>
              <span className="tag">Last {p.last}</span>
            </>
          )}
          {drill.tracksBall && <span className="tag">Ball</span>}
        </div>
        {(feet.right !== null || feet.left !== null) && (
          <p className="feet mono">
            <span className={side === 'right' ? 'on' : ''}>R {feet.right ?? '—'}</span>
            <span className={side === 'left' ? 'on' : ''}>L {feet.left ?? '—'}</span>
            <span className="feet-note">
              {gap === null
                ? `${other === 'left' ? 'Left' : 'Right'} foot not tried`
                : gap === 0
                  ? 'Feet level'
                  : `${gap > 0 ? (other === 'left' ? 'Left' : 'Right') : side === 'left' ? 'Left' : 'Right'} foot ${Math.abs(gap)} behind`}
            </span>
          </p>
        )}
        <button className="btn primary small" style={{ marginTop: 12 }} onClick={() => onStart(drill.id)}>
          <Play size={14} strokeWidth={3} /> Start drill
        </button>
      </div>
    </article>
  );
}

export function FocusScreen({
  sessions,
  playerName,
  side,
  weeklyGoal,
  planVersion = 0,
  onSideChange,
  onStart,
  onStartPlanned,
  onOpenReport,
  onBattle,
}: Props) {
  const week = sessionsThisWeek(sessions);
  const streak = streakDays(sessions);
  const avg = sessions.length ? Math.round(mean(sessions.map((s) => s.score))) : 0;
  const best = sessions.reduce((max, s) => Math.max(max, s.score), 0);
  const last = sessions[0];

  return (
    <>
      <header className="page-head">
        <span className="eyebrow">Hey {playerName}</span>
        <h1>
          Training
          <br />
          Session
        </h1>
      </header>

      {last ? (
        <>
          <div className="stats">
            <div>
              <span>Sessions</span>
              <strong>{sessions.length}</strong>
            </div>
            <div>
              <span>Avg score</span>
              <strong>{avg}</strong>
            </div>
            <div className="accent">
              <span>Best</span>
              <strong>{best}</strong>
            </div>
          </div>

          <div className="week" aria-label={`${week} of ${weeklyGoal} sessions this week`}>
            <div className="week-head">
              <span className="eyebrow">This week</span>
              <span className="mono">
                {week >= weeklyGoal ? 'Goal hit · ' : ''}
                {week} / {weeklyGoal}
                {streak >= 2 ? ` · ${streak}-day streak` : ''}
              </span>
            </div>
            <div className="week-bar">
              {Array.from({ length: weeklyGoal }, (_, i) => (
                <span key={i} className={i < week ? 'on' : ''} />
              ))}
            </div>
          </div>

          <div className="resume">
            <button className="resume-main" onClick={() => onOpenReport(last.id)}>
              <span className="eyebrow">Last session / {relativeDay(last.startedAt)}</span>
              <strong>{getDrill(last.drillId).name}</strong>
              <span className="mono resume-score">
                {last.score}
                <small>/100 · view report</small>
              </span>
            </button>
            <button className="btn primary" onClick={() => onStart(last.drillId)}>
              Go again
            </button>
          </div>
        </>
      ) : (
        <div className="welcome-card">
          <span className="eyebrow accent-text">First set</span>
          <p>
            Pick a drill below. Prop your phone 2–3 m away at waist height, side-on, with your whole body in frame. A
            3-second countdown gives you time to get set.
          </p>
        </div>
      )}

      <PlanCard key={planVersion} sessions={sessions} weeklyGoal={weeklyGoal} side={side} onStart={onStartPlanned} />

      <div className="section-head">
        <span>Drills</span>
        <button
          className="foot-toggle"
          onClick={() => onSideChange(side === 'right' ? 'left' : 'right')}
          aria-label={`Kicking foot: ${side}. Tap to switch.`}
        >
          {side === 'right' ? 'Right' : 'Left'} foot <ArrowLeftRight size={14} />
        </button>
      </div>

      {DRILLS.map((drill, i) => (
        <DrillRow key={drill.id} drill={drill} index={i} sessions={sessions} side={side} onStart={onStart} />
      ))}

      <div className="section-head" style={{ marginTop: 24 }}>
        <span>Battle</span>
      </div>
      <div className="battle-cta">
        <p>Two players, two shots each, one phone. The app picks who has the better technique.</p>
        <button className="btn ghost block" onClick={onBattle}>
          Start a battle
        </button>
      </div>
    </>
  );
}
