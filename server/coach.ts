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
  /**
   * Set both to require a signed-in player: every request must then carry a valid Supabase session token.
   * Leave unset for local development with on-device accounts.
   */
  SUPABASE_URL?: string;
  SUPABASE_ANON_KEY?: string;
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

// Simple limit per caller (the signed-in player, or the IP address when accounts are off). Per-instance only.
const WINDOW_MS = 60_000;
const MAX_PER_WINDOW = 10;
const hits = new Map<string, number[]>();

function rateLimited(caller: string): boolean {
  const now = Date.now();
  const recent = (hits.get(caller) ?? []).filter((t) => now - t < WINDOW_MS);
  recent.push(now);
  hits.set(caller, recent);
  return recent.length > MAX_PER_WINDOW;
}

function json(body: unknown, status = 200): Response {
  return new Response(JSON.stringify(body), {
    status,
    headers: {
      'content-type': 'application/json',
      'access-control-allow-origin': '*',
      'access-control-allow-headers': 'content-type, authorization',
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

// Tokens Supabase has confirmed recently, so each player's requests don't all need a round trip.
const TOKEN_TTL_MS = 5 * 60_000;
const verified = new Map<string, { userId: string; until: number }>();

/** Returns the signed-in player's id, or null when the token is missing or not valid. */
async function verifyUser(request: Request, env: CoachEnv): Promise<string | null> {
  const header = request.headers.get('authorization') ?? '';
  const token = header.toLowerCase().startsWith('bearer ') ? header.slice(7).trim() : '';
  if (!token) return null;

  const cached = verified.get(token);
  if (cached && cached.until > Date.now()) return cached.userId;

  const res = await fetch(`${env.SUPABASE_URL!.replace(/\/$/, '')}/auth/v1/user`, {
    headers: { apikey: env.SUPABASE_ANON_KEY!, authorization: `Bearer ${token}` },
  }).catch(() => null);
  if (!res?.ok) return null;
  const user = (await res.json().catch(() => null)) as { id?: string } | null;
  if (!user?.id) return null;

  if (verified.size > 5000) verified.clear();
  verified.set(token, { userId: user.id, until: Date.now() + TOKEN_TTL_MS });
  return user.id;
}

/** Shared request guard: method, sign-in, rate limit, size and JSON parsing. Returns the body, or the Response to send. */
async function readBody(request: Request, env: CoachEnv): Promise<{ body: unknown } | Response> {
  if (request.method === 'OPTIONS') return json(null, 204);
  if (request.method !== 'POST') return json({ error: 'Method not allowed' }, 405);

  // With accounts configured, only signed-in players can spend the API budget, and limits apply per player.
  let caller = request.headers.get('cf-connecting-ip') ?? request.headers.get('x-forwarded-for') ?? 'local';
  if (env.SUPABASE_URL && env.SUPABASE_ANON_KEY) {
    const userId = await verifyUser(request, env);
    if (!userId) return json({ error: 'Sign in to use the coach' }, 401);
    caller = userId;
  }
  if (rateLimited(caller)) return json({ error: 'Too many requests. Try again in a minute.' }, 429);

  const text = await request.text();
  if (text.length > MAX_BODY_BYTES) return json({ error: 'Request too large' }, 413);
  try {
    return { body: JSON.parse(text) };
  } catch {
    return json({ error: 'Invalid JSON' }, 400);
  }
}

/** One structured-output call to Claude. Returns the parsed JSON, or the Response to send on failure. */
async function askClaude<T>(
  env: CoachEnv,
  system: string,
  prompt: string,
  schema: Record<string, unknown>,
): Promise<{ value: T } | Response> {
  // With no key set, the SDK falls back to ANTHROPIC_AUTH_TOKEN or an `ant auth login` profile.
  const client = new Anthropic(env.ANTHROPIC_API_KEY ? { apiKey: env.ANTHROPIC_API_KEY } : {});

  try {
    const response = await client.beta.messages.create({
      model: env.COACH_MODEL || DEFAULT_MODEL,
      max_tokens: 4000,
      // Short write-ups from structured numbers don't need deep reasoning; low effort keeps them fast.
      output_config: { effort: 'low', format: { type: 'json_schema', schema } },
      // If a safety classifier declines, re-run on Anthropic's recommended fallback model.
      betas: ['server-side-fallback-2026-07-01'],
      fallbacks: 'default',
      system,
      messages: [{ role: 'user', content: prompt }],
    });

    if (response.stop_reason === 'refusal') return json({ error: 'Coach unavailable for this request' }, 502);
    const out = response.content.find((b) => b.type === 'text');
    if (!out || out.type !== 'text') return json({ error: 'Empty response' }, 502);
    return { value: JSON.parse(out.text) as T };
  } catch (error) {
    if (error instanceof Anthropic.AuthenticationError) {
      return json({ error: 'Coach is not configured (missing or invalid API key)' }, 503);
    }
    if (error instanceof Anthropic.RateLimitError) return json({ error: 'Coach is busy. Try again shortly.' }, 503);
    if (error instanceof Anthropic.APIError) return json({ error: 'Coach request failed' }, 502);
    if (error instanceof SyntaxError) return json({ error: 'Coach returned an unreadable answer' }, 502);
    // Anything else, e.g. no API key, auth token or `ant auth login` profile on the server. Log it for the
    // operator, but give the app a clean answer so it can fall back gracefully.
    console.error('[coach]', error);
    const missingCredentials = error instanceof Error && /authentication method/i.test(error.message);
    return json(
      { error: missingCredentials ? 'Coach is not set up yet (no Claude API key on the server)' : 'Coach unavailable' },
      503,
    );
  }
}

export async function handleCoach(request: Request, env: CoachEnv): Promise<Response> {
  const read = await readBody(request, env);
  if (read instanceof Response) return read;
  const req = parseRequest(read.body);
  if (!req) return json({ error: 'Invalid session data' }, 400);

  const result = await askClaude<CoachNote>(env, SYSTEM, buildPrompt(req), NOTE_SCHEMA);
  return result instanceof Response ? result : json({ note: result.value });
}

// ---- Weekly plan ----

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
}

interface PlanRequest {
  weeklyGoal: number;
  side: 'left' | 'right';
  drills: {
    drillId: string;
    sessions: number;
    lastScore: number | null;
    bestScore: number | null;
    daysSinceLast: number | null;
    summaries: MetricInput[];
  }[];
}

const PLAN_SCHEMA = {
  type: 'object',
  additionalProperties: false,
  required: ['summary', 'sessions'],
  properties: {
    summary: { type: 'string', description: '1-2 sentences on what this week is about and why.' },
    sessions: {
      type: 'array',
      items: {
        type: 'object',
        additionalProperties: false,
        required: ['title', 'drillId', 'reps', 'focus', 'cue'],
        properties: {
          title: { type: 'string', description: 'Short session name, 2-4 words.' },
          drillId: { type: 'string', enum: DRILLS.map((d) => d.id) },
          reps: { type: 'integer', enum: [5, 10, 20], description: 'Reps for the set.' },
          focus: { type: 'string', description: 'The one metric or quality this session targets.' },
          cue: { type: 'string', description: 'One physical cue to hold in mind during the set.' },
        },
      },
    },
  },
};

const PLAN_SYSTEM = `You are the coach inside TEKKERSUP, a soccer technique app. Build a one-week training plan from the player's recent numbers.
Write like a good grassroots coach: direct, encouraging, specific, no jargon, second person.
Weight the week toward the player's weakest metrics, but include every drill at least once when the week has room, and vary the focus between sessions.
Start with shorter, slower sets and build up. A drill the player has never tried gets a 5-rep introduction first.
Only use the drills provided. Never invent numbers that are not in the data.
This is coaching guidance, not medical or injury advice.`;

function parsePlanRequest(raw: unknown): PlanRequest | null {
  if (!raw || typeof raw !== 'object') return null;
  const r = raw as Record<string, unknown>;
  const weeklyGoal = num(r.weeklyGoal, 1, 7);
  if (weeklyGoal === null || (r.side !== 'left' && r.side !== 'right')) return null;
  if (!Array.isArray(r.drills) || r.drills.length > DRILLS.length) return null;
  const drills: PlanRequest['drills'] = [];
  for (const d of r.drills) {
    if (typeof d?.drillId !== 'string' || !DRILLS.some((x) => x.id === d.drillId)) return null;
    const sessions = num(d.sessions, 0, 100_000);
    const summaries = parseMetrics(d.summaries ?? []);
    if (sessions === null || !summaries) return null;
    drills.push({
      drillId: d.drillId,
      sessions,
      lastScore: num(d.lastScore, 0, 100),
      bestScore: num(d.bestScore, 0, 100),
      daysSinceLast: num(d.daysSinceLast, 0, 10_000),
      summaries,
    });
  }
  return { weeklyGoal: Math.round(weeklyGoal), side: r.side, drills };
}

function buildPlanPrompt(req: PlanRequest): string {
  const blocks = DRILLS.map((drill) => {
    const mine = req.drills.find((d) => d.drillId === drill.id);
    const metrics = (mine?.summaries ?? [])
      .map((m) => {
        const t = drill.metrics.find((x) => x.key === m.key);
        return t
          ? `  - ${t.label}: avg ${m.avg.toFixed(t.decimals)}${t.unit} (target ${t.min}-${t.max}${t.unit}), ${m.inRangePct}% in range`
          : null;
      })
      .filter(Boolean)
      .join('\n');
    const history =
      mine && mine.sessions > 0
        ? `${mine.sessions} sessions, last score ${mine.lastScore ?? '?'}, best ${mine.bestScore ?? '?'}, last trained ${mine.daysSinceLast ?? '?'} days ago.\n  Latest set:\n${metrics}`
        : 'Never tried.';
    return `<drill id="${drill.id}">\n${drill.name} (${drill.category}). ${drill.blurb}\n  Cues: ${drill.cues.join(' ')}\n  ${history}\n</drill>`;
  }).join('\n\n');

  return `${blocks}\n\nThe player kicks with the ${req.side} foot and wants ${req.weeklyGoal} sessions this week.\nWrite a plan with exactly ${req.weeklyGoal} sessions, in the order to do them.`;
}

export async function handlePlan(request: Request, env: CoachEnv): Promise<Response> {
  const read = await readBody(request, env);
  if (read instanceof Response) return read;
  const req = parsePlanRequest(read.body);
  if (!req) return json({ error: 'Invalid plan request' }, 400);

  const result = await askClaude<TrainingPlan>(env, PLAN_SYSTEM, buildPlanPrompt(req), PLAN_SCHEMA);
  if (result instanceof Response) return result;
  const plan = result.value;
  // The schema can't pin the array length, so enforce it here.
  plan.sessions = (plan.sessions ?? []).slice(0, req.weeklyGoal);
  if (plan.sessions.length === 0) return json({ error: 'Coach returned an empty plan' }, 502);
  return json({ plan });
}

/** Routes /api/coach and /api/plan. Returns null for any other path. */
export function route(pathname: string): ((request: Request, env: CoachEnv) => Promise<Response>) | null {
  if (pathname === '/api/coach') return handleCoach;
  if (pathname === '/api/plan') return handlePlan;
  return null;
}
