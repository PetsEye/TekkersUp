import { apiHeaders } from './supabase';
import type { SessionRecord, Side } from './analyzer';

const CHAT_URL: string = import.meta.env.VITE_COACH_URL
  ? import.meta.env.VITE_COACH_URL.replace(/\/coach$/, '/chat')
  : '/api/chat';
const DAY = 86_400_000;

export interface Point {
  x: number;
  y: number;
}

export interface Schematic {
  view: 'half' | 'full';
  goals: 'none' | 'one' | 'two';
  cones: Point[];
  players: (Point & { label: string; team: 'a' | 'b' })[];
  balls: Point[];
  zones: (Point & { w: number; h: number; label: string })[];
  arrows: { points: Point[]; style: 'run' | 'pass' | 'shot' | 'dribble'; label: string }[];
  labels: (Point & { text: string })[];
}

export interface DrillBlueprint {
  name: string;
  objective: string;
  category: string;
  players: number;
  durationMin: number;
  equipment: string[];
  trackedDrillId: string;
  setup: Schematic;
  steps: string[];
  coachingPoints: string[];
  reps: string;
}

export interface ChatMessage {
  role: 'user' | 'assistant';
  content: string;
}

export interface ChatReply {
  reply: string;
  drill: DrillBlueprint | null;
}

/** Recent sessions and the metrics that most often fall outside target. Only numbers and drill ids leave the device. */
function contextFor(sessions: SessionRecord[], side: Side, weeklyGoal: number) {
  const recent = sessions
    .filter((s) => s.reps.length > 0)
    .slice(0, 8)
    .map((s) => ({
      drillId: s.drillId,
      daysAgo: Math.max(0, Math.floor((Date.now() - s.startedAt) / DAY)),
      score: s.score,
    }));

  const byMetric = new Map<string, { inRange: number; count: number; label: string }>();
  for (const s of sessions.slice(0, 12)) {
    for (const m of s.summaries) {
      const row = byMetric.get(m.key) ?? { inRange: 0, count: 0, label: m.label };
      row.inRange += m.inRangePct;
      row.count += 1;
      byMetric.set(m.key, row);
    }
  }
  const weakest = [...byMetric.values()]
    .map((m) => ({ label: m.label, pct: m.inRange / m.count }))
    .filter((m) => m.pct < 80)
    .sort((a, b) => a.pct - b.pct)
    .slice(0, 4)
    .map((m) => `${m.label} (${Math.round(m.pct)}% in range)`);

  return { side, weeklyGoal, recent, weakest };
}

export async function sendChat(
  messages: ChatMessage[],
  sessions: SessionRecord[],
  side: Side,
  weeklyGoal: number,
): Promise<ChatReply> {
  const res = await fetch(CHAT_URL, {
    method: 'POST',
    headers: await apiHeaders(),
    body: JSON.stringify({
      messages: messages.slice(-12).map(({ role, content }) => ({ role, content })),
      context: contextFor(sessions, side, weeklyGoal),
    }),
  });
  const data = (await res.json().catch(() => ({}))) as ChatReply & { error?: string };
  if (!res.ok) throw new Error(data.error ?? 'Coach unavailable');
  return { reply: data.reply, drill: data.drill ?? null };
}
