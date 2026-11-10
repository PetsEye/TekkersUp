import type { SessionRecord, Side } from './analyzer';

export interface DrillProgress {
  count: number;
  last: number | null;
  best: number | null;
}

/** Per-drill score history for the home screen, for one foot. Sessions are stored newest first. */
export function drillProgress(sessions: SessionRecord[], drillId: string, side?: Side): DrillProgress {
  const mine = sessions.filter((s) => s.drillId === drillId && (!side || s.side === side));
  return {
    count: mine.length,
    last: mine[0]?.score ?? null,
    best: mine.length ? Math.max(...mine.map((s) => s.score)) : null,
  };
}

/** The session of the same drill, foot and player recorded just before this one. */
export function previousSession(sessions: SessionRecord[], session: SessionRecord): SessionRecord | undefined {
  return sessions
    .filter(
      (s) =>
        s.id !== session.id &&
        s.drillId === session.drillId &&
        s.side === session.side &&
        (s.playerName ?? '') === (session.playerName ?? '') &&
        s.startedAt < session.startedAt,
    )
    .sort((a, b) => b.startedAt - a.startedAt)[0];
}

export function relativeDay(ts: number): string {
  const day = 86_400_000;
  const start = new Date();
  start.setHours(0, 0, 0, 0);
  const diff = start.getTime() - ts;
  if (diff <= 0) return 'Today';
  if (diff <= day) return 'Yesterday';
  return new Date(ts).toLocaleDateString(undefined, { day: 'numeric', month: 'short' });
}

const DAY_MS = 86_400_000;

function startOfDay(ts: number): number {
  const d = new Date(ts);
  d.setHours(0, 0, 0, 0);
  return d.getTime();
}

/** Sessions since Monday 00:00 local time. */
export function sessionsThisWeek(sessions: SessionRecord[], now = Date.now()): number {
  const d = new Date(startOfDay(now));
  d.setDate(d.getDate() - ((d.getDay() + 6) % 7));
  return sessions.filter((s) => s.startedAt >= d.getTime()).length;
}

/** Consecutive days trained, ending today (or yesterday, so the streak isn't lost before today's session). */
export function streakDays(sessions: SessionRecord[], now = Date.now()): number {
  const days = new Set(sessions.map((s) => startOfDay(s.startedAt)));
  let day = startOfDay(now);
  if (!days.has(day)) day = startOfDay(day - DAY_MS / 2);
  let streak = 0;
  while (days.has(day)) {
    streak += 1;
    day = startOfDay(day - DAY_MS / 2);
  }
  return streak;
}

/** Records this session set, compared with the same player's earlier sessions. */
export function personalBests(session: SessionRecord, sessions: SessionRecord[]): string[] {
  const earlier = sessions.filter(
    (s) => s.id !== session.id && (s.playerName ?? '') === (session.playerName ?? '') && s.startedAt < session.startedAt,
  );
  const sameDrill = earlier.filter((s) => s.drillId === session.drillId && s.reps.length > 0);
  const out: string[] = [];
  if (session.reps.length === 0) return out;

  if (sameDrill.length > 0 && session.score > Math.max(...sameDrill.map((s) => s.score))) out.push('Best score yet');

  const speeds = (s: SessionRecord) => s.reps.flatMap((r) => (r.shot ? [r.shot.speedKmh] : []));
  const mine = speeds(session);
  const before = earlier.flatMap(speeds);
  if (mine.length > 0 && before.length > 0 && Math.max(...mine) > Math.max(...before)) {
    out.push(`Fastest shot: ${Math.round(Math.max(...mine))} km/h`);
  }

  if (sameDrill.length > 0 && session.reps.length > Math.max(...sameDrill.map((s) => s.reps.length))) {
    out.push(`Most reps: ${session.reps.length}`);
  }

  const perfect = session.reps.filter((r) => r.score === 100).length;
  if (perfect === session.reps.length && session.reps.length >= 3 && !sameDrill.some((s) => s.score === 100)) {
    out.push('First perfect set');
  }
  return out;
}

/** Average of the last three scores on each foot, so the gap between strong and weak foot is visible. */
export function footAverages(sessions: SessionRecord[], drillId: string): Record<Side, number | null> {
  const avg = (side: Side) => {
    const scores = sessions
      .filter((s) => s.drillId === drillId && s.side === side && s.reps.length > 0)
      .slice(0, 3)
      .map((s) => s.score);
    return scores.length ? Math.round(scores.reduce((a, b) => a + b, 0) / scores.length) : null;
  };
  return { right: avg('right'), left: avg('left') };
}
