import { apiHeaders } from './supabase';
import { DRILLS } from './drills';
import type { Side, SessionRecord } from './analyzer';

/** AI weekly training plan from /api/plan, kept on the device. */
export interface PlanSession {
  title: string;
  drillId: string;
  reps: number;
  focus: string;
  cue: string;
}

export interface TrainingPlan {
  summary: string;
  sessions: PlanSession[];
  createdAt: number;
}

const PLAN_KEY = 'tekkersup.plan';
const PLAN_URL: string = (import.meta.env.VITE_COACH_URL ?? '/api/coach').replace(/\/coach$/, '/plan');
const DAY = 86_400_000;
const WEEK = 7 * DAY;

export function loadPlan(): TrainingPlan | null {
  try {
    const plan = JSON.parse(localStorage.getItem(PLAN_KEY) ?? 'null') as TrainingPlan | null;
    // Drop plans that name drills this build doesn't have.
    return plan && plan.sessions.every((s) => DRILLS.some((d) => d.id === s.drillId)) ? plan : null;
  } catch {
    return null;
  }
}

/** Saves the plan. Pass `changed: true` for a change the player made, so sync knows this device is newest. */
export function savePlan(plan: TrainingPlan | null, changed = false): void {
  if (plan) localStorage.setItem(PLAN_KEY, JSON.stringify(plan));
  else localStorage.removeItem(PLAN_KEY);
  if (changed) {
    localStorage.setItem('tekkersup.settingsAt', String(Date.now()));
    window.dispatchEvent(new Event('tekkersup:changed'));
  }
}

export function planExpired(plan: TrainingPlan, now = Date.now()): boolean {
  return now - plan.createdAt > WEEK;
}

/**
 * Which planned sessions are done: each session trained since the plan was made ticks off the first
 * unticked planned session of the same drill.
 */
export function planProgress(plan: TrainingPlan, sessions: SessionRecord[]): boolean[] {
  const done = plan.sessions.map(() => false);
  const since = sessions.filter((s) => s.startedAt >= plan.createdAt && s.reps.length > 0);
  for (const s of since) {
    const i = plan.sessions.findIndex((p, idx) => !done[idx] && p.drillId === s.drillId);
    if (i >= 0) done[i] = true;
  }
  return done;
}

/** Only numbers go to the server: no video, no email, no names. */
export async function fetchPlan(sessions: SessionRecord[], weeklyGoal: number, side: Side): Promise<TrainingPlan> {
  const now = Date.now();
  const drills = DRILLS.map((drill) => {
    const mine = sessions.filter((s) => s.drillId === drill.id && s.reps.length > 0);
    const last = mine[0];
    return {
      drillId: drill.id,
      sessions: mine.length,
      lastScore: last?.score ?? null,
      bestScore: mine.length ? Math.max(...mine.map((s) => s.score)) : null,
      daysSinceLast: last ? Math.max(0, Math.floor((now - last.startedAt) / DAY)) : null,
      summaries: last ? last.summaries.map(({ key, avg, inRangePct }) => ({ key, avg, inRangePct })) : [],
    };
  });

  const res = await fetch(PLAN_URL, {
    method: 'POST',
    headers: await apiHeaders(),
    body: JSON.stringify({ weeklyGoal, side, drills }),
  });
  const data = (await res.json().catch(() => ({}))) as { plan?: Omit<TrainingPlan, 'createdAt'>; error?: string };
  if (!res.ok || !data.plan) throw new Error(data.error ?? 'Coach unavailable');
  return { ...data.plan, createdAt: now };
}
