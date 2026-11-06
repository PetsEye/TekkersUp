import Anthropic from '@anthropic-ai/sdk';
import { DRILLS } from '../src/lib/drills.ts';

/**
 * POST /api/coach
 *
 * Takes a finished set's numbers (never video, never the player's email) and returns a short,
 * personal coaching note from Claude. Runtime-neutral: uses only Fetch API Request/Response,
 * so it runs in the Vite dev server and on Cloudflare Workers unchanged.
 */

export interface CoachEnv {
  ANTHROPIC_API_KEY?: string;
  /** Override the model, e.g. claude-sonnet-5-5 or claude-haiku-5-5 to cut cost. */
  COACH_MODEL?: string;
}

export interface CoachNote {
  headline: string;
  focus: string;
  why: string;
  nextSet: string;
}

interface MetricInput {
  key: string;
  avg: number;
  inRangePct: number;
}

interface CoachRequest {
  drillId: string;
  side: 'left' | 'right';
  score: number;
  repScores: number[];
  summaries: MetricInput[];
  shots?: { count: number; onTarget: number; avgKmh: number };
  history: { daysAgo: number; score: number; summaries: MetricInput[] }[];
}

const DEFAULT_MODEL = 'claude-opus-5-5';
const MAX_BODY_BYTES = 16_000;

const NOTE_SCHEMA = {
  type: 'object',
  additionalProperties: false,
  required: ['headline', 'focus', 'why', 'nextSet'],
  properties: {
    headline: { type: 'string', description: 'One punchy line, max ~10 words, about this set.' },
    focus: { type: 'string', description: 'The single most important thing to fix next, as a physical cue.' },
    why: {
      type: 'string',
      description: '1-2 sentences linking the numbers to the cue. Mention a trend vs history if there is one.',
    },
    nextSet: { type: 'string', description: 'A concrete instruction for the next set, e.g. reps and what to feel.' },
  },
} as const;

const SYSTEM = `You are the coach inside TEKKERSUP, a soccer technique app. A phone camera measured a player's set with pose estimation.
Write like a good grassroots coach talking to the player: direct, encouraging, specific, no jargon, second person.
Pick ONE focus. Prefer the metric with the lowest in-range percentage, but if two metrics are linked (e.g. a shallow backswing causing a lean back), say so.
Use the history to call out improvement or regression when it is clear. Never invent numbers that are not in the data.
Measurements are 2D estimates from one camera: this is coaching guidance, not medical or injury advice. Do not diagnose pain or injuries.`;

// Simple per-IP limit. Per-instance only: a real deployment should also require a signed-in user.
const WINDOW_MS = 60_000;
const MAX_PER_WINDOW = 10;
const hits = new Map<string, number[]>();

function rateLimited(ip: string): boolean {
  const now = Date.now();
  const recent = (hits.get(ip) ?? []).filter((t) => now - t < WINDOW_MS);
  recent.push(now);
  hits.set(ip, recent);
  return recent.length > MAX_PER_WINDOW;
}

function json(body: unknown, status = 200): Response {
  return new Response(JSON.stringify(body), {
    status,
    headers: {
      'content-type': 'application/json',
      'access-control-allow-origin': '*',
      'access-control-allow-headers': 'content-type',
    },
  });
}

const num = (v: unknown, lo: number, hi: number): number | null =>
  typeof v === 'number' && Number.isFinite(v) && v >= lo && v <= hi ? v : null;

function parseMetrics(raw: unknown): MetricInput[] | null {
  if (!Array.isArray(raw) || raw.length > 10) return null;
  const out: MetricInput[] = [];
  for (const m of raw) {
    const key = typeof m?.key === 'string' ? m.key.slice(0, 32) : null;
    const avg = num(m?.avg, -1000, 1000);
    const pct = num(m?.inRangePct, 0, 100);
    if (!key || avg === null || pct === null) return null;
    out.push({ key, avg, inRangePct: pct });
  }
  return out;
}

function parseRequest(raw: unknown): CoachRequest | null {
  if (!raw || typeof raw !== 'object') return null;
  const r = raw as Record<string, unknown>;
  if (typeof r.drillId !== 'string' || !DRILLS.some((d) => d.id === r.drillId)) return null;
  if (r.side !== 'left' && r.side !== 'right') return null;
  const score = num(r.score, 0, 100);
  const summaries = parseMetrics(r.summaries);
  if (score === null || !summaries) return null;
  if (!Array.isArray(r.repScores) || r.repScores.length > 100) return null;
  const repScores = r.repScores.map((s) => num(s, 0, 100));
  if (repScores.some((s) => s === null)) return null;

  const history: CoachRequest['history'] = [];
  if (Array.isArray(r.history)) {
    for (const h of r.history.slice(0, 10)) {
      const daysAgo = num(h?.daysAgo, 0, 10_000);
      const hScore = num(h?.score, 0, 100);
      const hSummaries = parseMetrics(h?.summaries);
      if (daysAgo === null || hScore === null || !hSummaries) return null;
      history.push({ daysAgo, score: hScore, summaries: hSummaries });
    }
  }

  let shots: CoachRequest['shots'];
  if (r.shots && typeof r.shots === 'object') {
    const s = r.shots as Record<string, unknown>;
    const count = num(s.count, 0, 100);
    const onTarget = num(s.onTarget, 0, 100);
    const avgKmh = num(s.avgKmh, 0, 300);
    if (count !== null && onTarget !== null && avgKmh !== null) shots = { count, onTarget, avgKmh };
  }

  return { drillId: r.drillId, side: r.side, score, repScores: repScores as number[], summaries, shots, history };
}

function buildPrompt(req: CoachRequest): string {
  const drill = DRILLS.find((d) => d.id === req.drillId)!;
  const fmt = (ms: MetricInput[]) =>
    ms
      .map((m) => {
        const t = drill.metrics.find((x) => x.key === m.key);
        return t
          ? `- ${t.label}: avg ${m.avg.toFixed(t.decimals)}${t.unit} (target ${t.min}-${t.max}${t.unit}), ${m.inRangePct}% of reps in range`
          : null;
      })
      .filter(Boolean)
      .join('\n');

  const targets = drill.metrics
    .map((t) => `- ${t.label} (${t.min}-${t.max}${t.unit}). Too low: ${t.tipLow} Too high: ${t.tipHigh}`)
    .join('\n');

  const history = req.history.length
    ? req.history.map((h) => `${h.daysAgo === 0 ? 'Earlier today' : `${h.daysAgo} days ago`}: score ${h.score}\n${fmt(h.summaries)}`).join('\n\n')
    : 'No earlier sessions of this drill.';

  return `<drill>
${drill.name} (${drill.category}), ${req.side} foot.
${drill.blurb}
Coaching cues: ${drill.cues.join(' ')}
Targets and standard tips:
${targets}
</drill>

<this_set>
Score ${req.score}/100 over ${req.repScores.length} reps. Rep scores: ${req.repScores.join(', ')}.
${fmt(req.summaries)}${req.shots ? `\nShots: ${req.shots.onTarget} of ${req.shots.count} on target, average ${Math.round(req.shots.avgKmh)} km/h.` : ''}
</this_set>

<history newest_first="true">
${history}
</history>

Write the coaching note for this set.`;
}

export async function handleCoach(request: Request, env: CoachEnv): Promise<Response> {
  if (request.method === 'OPTIONS') return json(null, 204);
  if (request.method !== 'POST') return json({ error: 'Method not allowed' }, 405);

  const ip = request.headers.get('cf-connecting-ip') ?? request.headers.get('x-forwarded-for') ?? 'local';
  if (rateLimited(ip)) return json({ error: 'Too many requests. Try again in a minute.' }, 429);

  const text = await request.text();
  if (text.length > MAX_BODY_BYTES) return json({ error: 'Request too large' }, 413);
  let body: unknown;
  try {
    body = JSON.parse(text);
  } catch {
    return json({ error: 'Invalid JSON' }, 400);
  }
  const req = parseRequest(body);
  if (!req) return json({ error: 'Invalid session data' }, 400);

  // With no key set, the SDK falls back to ANTHROPIC_AUTH_TOKEN or an `ant auth login` profile.
  const client = new Anthropic(env.ANTHROPIC_API_KEY ? { apiKey: env.ANTHROPIC_API_KEY } : {});

  try {
    const response = await client.beta.messages.create({
      model: env.COACH_MODEL || DEFAULT_MODEL,
      max_tokens: 4000,
      // A short note from structured numbers doesn't need deep reasoning; low effort keeps it fast.
      output_config: { effort: 'low', format: { type: 'json_schema', schema: NOTE_SCHEMA } },
      // If a safety classifier declines, re-run on Anthropic's recommended fallback model.
      betas: ['server-side-fallback-2026-07-01'],
      fallbacks: 'default',
      system: SYSTEM,
      messages: [{ role: 'user', content: buildPrompt(req) }],
    });

    if (response.stop_reason === 'refusal') return json({ error: 'Coach unavailable for this set' }, 502);
    const out = response.content.find((b) => b.type === 'text');
    if (!out || out.type !== 'text') return json({ error: 'Empty response' }, 502);
    const note = JSON.parse(out.text) as CoachNote;
    return json({ note });
  } catch (error) {
    if (error instanceof Anthropic.AuthenticationError) {
      return json({ error: 'Coach is not configured (missing or invalid API key)' }, 503);
    }
    if (error instanceof Anthropic.RateLimitError) return json({ error: 'Coach is busy. Try again shortly.' }, 503);
    if (error instanceof Anthropic.APIError) return json({ error: 'Coach request failed' }, 502);
    if (error instanceof SyntaxError) return json({ error: 'Coach returned an unreadable note' }, 502);
    // Anything else, e.g. no API key, auth token or `ant auth login` profile on the server. Log it for the
    // operator, but give the app a clean answer so it can fall back to the rule-based pointers.
    console.error('[coach]', error);
    const missingCredentials = error instanceof Error && /authentication method/i.test(error.message);
    return json(
      { error: missingCredentials ? 'Coach is not set up yet (no Claude API key on the server)' : 'Coach unavailable' },
      503,
    );
  }
}
