import { apiHeaders } from './supabase';
import type { CoachNote, SessionRecord } from './analyzer';

/** Same-origin in dev (Vite serves it); set VITE_COACH_URL when the API is deployed elsewhere. */
const COACH_URL: string = import.meta.env.VITE_COACH_URL ?? '/api/coach';
const DAY = 86_400_000;

/** Only numbers go to the server: no video, no email, no names. */
export function coachRequest(session: SessionRecord, sessions: SessionRecord[]) {
  const metrics = (s: SessionRecord) => s.summaries.map(({ key, avg, inRangePct }) => ({ key, avg, inRangePct }));
  const shots = session.reps.flatMap((r) => (r.shot ? [r.shot] : []));
  const history = sessions
    .filter(
      (s) =>
        s.id !== session.id &&
        s.drillId === session.drillId &&
        (s.playerName ?? '') === (session.playerName ?? '') &&
        s.startedAt < session.startedAt &&
        s.reps.length > 0,
    )
    .sort((a, b) => b.startedAt - a.startedAt)
    .slice(0, 8)
    .map((s) => ({
      daysAgo: Math.max(0, Math.floor((session.startedAt - s.startedAt) / DAY)),
      score: s.score,
      summaries: metrics(s),
    }));

  return {
    drillId: session.drillId,
    side: session.side,
    score: session.score,
    repScores: session.reps.map((r) => r.score),
    summaries: metrics(session),
    shots: shots.length
      ? {
          count: shots.length,
          onTarget: shots.filter((s) => s.onTarget).length,
          avgKmh: shots.reduce((sum, s) => sum + s.speedKmh, 0) / shots.length,
        }
      : undefined,
    history,
  };
}

export async function fetchCoachNote(session: SessionRecord, sessions: SessionRecord[]): Promise<CoachNote> {
  const res = await fetch(COACH_URL, {
    method: 'POST',
    headers: await apiHeaders(),
    body: JSON.stringify(coachRequest(session, sessions)),
  });
  const data = (await res.json().catch(() => ({}))) as { note?: CoachNote; error?: string };
  if (!res.ok || !data.note) throw new Error(data.error ?? 'Coach unavailable');
  return data.note;
}
