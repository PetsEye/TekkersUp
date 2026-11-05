import type { SessionRecord } from './analyzer';

export interface DrillProgress {
  count: number;
  last: number | null;
  best: number | null;
}

/** Per-drill score history for the home screen. Sessions are stored newest first. */
export function drillProgress(sessions: SessionRecord[], drillId: string): DrillProgress {
  const mine = sessions.filter((s) => s.drillId === drillId);
  return {
    count: mine.length,
    last: mine[0]?.score ?? null,
    best: mine.length ? Math.max(...mine.map((s) => s.score)) : null,
  };
}

/** The session of the same drill and player recorded just before this one. */
export function previousSession(sessions: SessionRecord[], session: SessionRecord): SessionRecord | undefined {
  return sessions
    .filter(
      (s) =>
        s.id !== session.id &&
        s.drillId === session.drillId &&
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
