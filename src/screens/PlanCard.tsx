import { useState } from 'react';
import { Check, Sparkles } from 'lucide-react';
import { getDrill } from '../lib/drills';
import { fetchPlan, loadPlan, planExpired, planProgress, savePlan, type TrainingPlan } from '../lib/plan';
import type { SessionRecord, Side } from '../lib/analyzer';

interface Props {
  sessions: SessionRecord[];
  weeklyGoal: number;
  side: Side;
  onStart: (drillId: string, reps: number) => void;
}

/** AI weekly plan on the Train screen: build it, see what's next, start the next session with its rep target. */
export function PlanCard({ sessions, weeklyGoal, side, onStart }: Props) {
  const [plan, setPlan] = useState<TrainingPlan | null>(loadPlan);
  const [state, setState] = useState<'idle' | 'loading' | 'error'>('idle');
  const [error, setError] = useState('');

  const build = () => {
    setState('loading');
    fetchPlan(sessions, weeklyGoal, side)
      .then((p) => {
        savePlan(p, true);
        setPlan(p);
        setState('idle');
      })
      .catch((e: unknown) => {
        setError(e instanceof Error ? e.message : 'Coach unavailable');
        setState('error');
      });
  };

  const done = plan ? planProgress(plan, sessions) : [];
  const nextIndex = done.findIndex((d) => !d);
  const finished = plan !== null && nextIndex === -1;
  const stale = plan !== null && (planExpired(plan) || finished);

  return (
    <section className="plan-card" aria-live="polite">
      <div className="plan-head">
        <span className="eyebrow accent-text">
          <Sparkles size={12} /> This week's plan
        </span>
        {plan && state !== 'loading' && (
          <button className="link" onClick={build}>
            {stale ? 'Build next week' : 'Rebuild'}
          </button>
        )}
      </div>

      {state === 'loading' ? (
        <div className="coach-loading">
          <span />
          <span />
          <span />
          <p>Building your week…</p>
        </div>
      ) : plan ? (
        <>
          <p>{finished ? 'Plan complete. Nice work this week.' : plan.summary}</p>
          <ol className="plan-list">
            {plan.sessions.map((s, i) => (
              <li key={i} className={done[i] ? 'done' : i === nextIndex ? 'next' : ''}>
                <span className="plan-num mono">{done[i] ? <Check size={14} /> : i + 1}</span>
                <div>
                  <strong>{s.title}</strong>
                  <span className="mono plan-meta">
                    {getDrill(s.drillId).name} · {s.reps} reps
                  </span>
                  {i === nextIndex && (
                    <>
                      <p>
                        {s.focus} {s.cue}
                      </p>
                      <button className="btn primary small" onClick={() => onStart(s.drillId, s.reps)}>
                        Start session {i + 1}
                      </button>
                    </>
                  )}
                </div>
              </li>
            ))}
          </ol>
        </>
      ) : (
        <>
          <p>
            Get a {weeklyGoal}-session plan built around your weakest numbers
            {sessions.length === 0 ? ', or a starter week if you have not trained yet' : ''}.
          </p>
          <button className="btn primary small" style={{ marginTop: 12 }} onClick={build}>
            Build my plan
          </button>
        </>
      )}
      {state === 'error' && <p className="auth-error">{error}</p>}
    </section>
  );
}
