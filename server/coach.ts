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

// ---- Player chat and drill design ----

export interface ChatMessage {
  role: 'user' | 'assistant';
  content: string;
}

export interface ChatContext {
  side: 'left' | 'right';
  weeklyGoal: number;
  recent: { drillId: string; daysAgo: number; score: number }[];
  weakest: string[];
}

export interface SchematicPoint {
  x: number;
  y: number;
}

export interface DrillSchematic {
  view: 'half' | 'full';
  goals: 'none' | 'one' | 'two';
  cones: SchematicPoint[];
  players: (SchematicPoint & { label: string; team: 'a' | 'b' })[];
  balls: SchematicPoint[];
  zones: (SchematicPoint & { w: number; h: number; label: string })[];
  arrows: { points: SchematicPoint[]; style: 'run' | 'pass' | 'shot' | 'dribble'; label: string }[];
  labels: (SchematicPoint & { text: string })[];
}

export interface DrillBlueprint {
  name: string;
  objective: string;
  category: string;
  players: number;
  durationMin: number;
  equipment: string[];
  trackedDrillId: string;
  setup: DrillSchematic;
  steps: string[];
  coachingPoints: string[];
  reps: string;
}

interface ChatRequest {
  messages: ChatMessage[];
  context: ChatContext;
}

const point = {
  type: 'object',
  additionalProperties: false,
  required: ['x', 'y'],
  properties: { x: { type: 'number' }, y: { type: 'number' } },
} as const;

const CHAT_SCHEMA = {
  type: 'object',
  additionalProperties: false,
  required: ['reply', 'hasDrill', 'drill'],
  properties: {
    reply: {
      type: 'string',
      description: 'The coach reply. Short, direct, second person. One or two short paragraphs. No em dashes.',
    },
    hasDrill: {
      type: 'boolean',
      description: 'True when you designed or changed a drill in this reply, so the app should draw it.',
    },
    drill: {
      type: 'object',
      additionalProperties: false,
      required: [
        'name',
        'objective',
        'category',
        'players',
        'durationMin',
        'equipment',
        'trackedDrillId',
        'setup',
        'steps',
        'coachingPoints',
        'reps',
      ],
      properties: {
        name: { type: 'string', description: 'Drill name, 2 to 5 words.' },
        objective: { type: 'string', description: 'What the drill trains, one sentence.' },
        category: { type: 'string', description: 'Two word category, e.g. Finishing, First touch, Pressing.' },
        players: { type: 'integer', minimum: 1, maximum: 22 },
        durationMin: { type: 'integer', minimum: 3, maximum: 90 },
        equipment: { type: 'array', items: { type: 'string' } },
        trackedDrillId: {
          type: 'string',
          enum: [...DRILLS.map((d) => d.id), ''],
          description: 'The catalog drill whose camera scoring fits best, or an empty string when none fits.',
        },
        setup: {
          type: 'object',
          additionalProperties: false,
          required: ['view', 'goals', 'cones', 'players', 'balls', 'zones', 'arrows', 'labels'],
          properties: {
            view: { type: 'string', enum: ['half', 'full'] },
            goals: { type: 'string', enum: ['none', 'one', 'two'] },
            cones: { type: 'array', items: point },
            players: {
              type: 'array',
              items: {
                type: 'object',
                additionalProperties: false,
                required: ['x', 'y', 'label', 'team'],
                properties: {
                  x: { type: 'number' },
                  y: { type: 'number' },
                  label: { type: 'string' },
                  team: { type: 'string', enum: ['a', 'b'] },
                },
              },
            },
            balls: { type: 'array', items: point },
            zones: {
              type: 'array',
              items: {
                type: 'object',
                additionalProperties: false,
                required: ['x', 'y', 'w', 'h', 'label'],
                properties: {
                  x: { type: 'number' },
                  y: { type: 'number' },
                  w: { type: 'number' },
                  h: { type: 'number' },
                  label: { type: 'string' },
                },
              },
            },
            arrows: {
              type: 'array',
              items: {
                type: 'object',
                additionalProperties: false,
                required: ['points', 'style', 'label'],
                properties: {
                  points: { type: 'array', items: point },
                  style: { type: 'string', enum: ['run', 'pass', 'shot', 'dribble'] },
                  label: { type: 'string' },
                },
              },
            },
            labels: {
              type: 'array',
              items: {
                type: 'object',
                additionalProperties: false,
                required: ['x', 'y', 'text'],
                properties: { x: { type: 'number' }, y: { type: 'number' }, text: { type: 'string' } },
              },
            },
          },
        },
        steps: { type: 'array', items: { type: 'string' } },
        coachingPoints: { type: 'array', items: { type: 'string' } },
        reps: { type: 'string', description: 'Sets and reps or a time block, e.g. 4 sets of 6 shots each side.' },
      },
    },
  },
} as const;

const CHAT_SYSTEM = `You are Coach, the AI inside TEKKERSUP, a soccer technique app.
You have two jobs. Answer the player's question like a good grassroots coach: direct, warm, specific, no jargon.
When the player wants a drill, design one and draw it by filling in the drill setup.

Drawing rules:
- Coordinates are normalized: x 0 is the left touchline and 1 the right, y 0 the top and 1 the bottom.
- Keep every element between 0.05 and 0.95.
- On a half pitch the attacking goal is at the right edge. Put one goal there when the drill finishes at goal.
- Mark players with a short label such as ST, CM, DEF or 1. Team a is the player or attacking team, team b is the opponent.
- Use arrows to show movement. style run is a run without the ball, pass is a pass, shot is a shot, dribble is a dribble.
- Use zones for areas such as a scoring zone or a pressing box, with a short label.
- Keep the drawing readable: at most 8 cones, 6 players, 4 zones and 6 arrows. Do not overlap labels.
- Give every arrow at least two points.

Camera tracking:
- If the drill is close to a catalog drill, set trackedDrillId to its id so the phone can score the player's technique. Otherwise use an empty string.
- Catalog drills:
${DRILLS.map((d) => `  ${d.id}: ${d.name} (${d.category})`).join('\n')}

Return hasDrill false for a question that does not design or change a drill, and still fill drill with an empty or simple placeholder object.
Prefer one clear drill per reply. If the player asks for a whole session, design one drill and suggest the next step in the reply.
Write in the player's language. Never use em dashes or en dashes. Never diagnose pain or injury: suggest seeing a physio for pain.`;

function parseChatRequest(raw: unknown): ChatRequest | null {
  if (!raw || typeof raw !== 'object') return null;
  const r = raw as Record<string, unknown>;
  if (!Array.isArray(r.messages) || r.messages.length === 0 || r.messages.length > 20) return null;

  const messages: ChatMessage[] = [];
  for (const m of r.messages) {
    const role = m?.role === 'assistant' ? 'assistant' : m?.role === 'user' ? 'user' : null;
    const content = typeof m?.content === 'string' ? m.content.trim().slice(0, 2000) : '';
    if (!role || !content) return null;
    messages.push({ role, content });
  }
  if (messages[messages.length - 1].role !== 'user') return null;

  const c = r.context && typeof r.context === 'object' ? (r.context as Record<string, unknown>) : {};
  if (c.side !== 'left' && c.side !== 'right') return null;
  const weeklyGoal = num(c.weeklyGoal, 1, 7);
  if (weeklyGoal === null) return null;

  const recent: ChatContext['recent'] = [];
  if (Array.isArray(c.recent)) {
    for (const h of c.recent.slice(0, 8)) {
      const drillId = typeof h?.drillId === 'string' && DRILLS.some((d) => d.id === h.drillId) ? h.drillId : null;
      const daysAgo = num(h?.daysAgo, 0, 10_000);
      const score = num(h?.score, 0, 100);
      if (!drillId || daysAgo === null || score === null) return null;
      recent.push({ drillId, daysAgo: Math.round(daysAgo), score: Math.round(score) });
    }
  }

  const weakest: string[] = [];
  if (Array.isArray(c.weakest)) {
    for (const w of c.weakest.slice(0, 8)) {
      if (typeof w === 'string' && w.trim()) weakest.push(w.trim().slice(0, 80));
    }
  }

  return { messages, context: { side: c.side, weeklyGoal: Math.round(weeklyGoal), recent, weakest } };
}

function buildChatPrompt(req: ChatRequest): string {
  const { context } = req;
  const history = context.recent.length
    ? context.recent.map((r) => {
        const drill = DRILLS.find((d) => d.id === r.drillId)!;
        return `- ${drill.name}: score ${r.score}, ${r.daysAgo === 0 ? 'today' : `${r.daysAgo} days ago`}`;
      }).join('\n')
    : 'No sessions yet.';

  const transcript = req.messages
    .map((m) => `${m.role === 'user' ? 'Player' : 'Coach'}: ${m.content}`)
    .join('\n\n');

  return `<player>
Kicks with the ${context.side} foot. Wants ${context.weeklyGoal} sessions a week.
Weakest metrics from recent sets: ${context.weakest.length ? context.weakest.join(', ') : 'not measured yet'}.
Recent sessions:
${history}
</player>

<conversation>
${transcript}
</conversation>

Reply to the player's latest message. If it asks for a drill, design it and draw it.`;
}

export async function handleChat(request: Request, env: CoachEnv): Promise<Response> {
  const read = await readBody(request, env);
  if (read instanceof Response) return read;
  const req = parseChatRequest(read.body);
  if (!req) return json({ error: 'Invalid chat request' }, 400);

  const result = await askClaude<{ reply: string; hasDrill: boolean; drill: DrillBlueprint }>(
    env,
    CHAT_SYSTEM,
    buildChatPrompt(req),
    CHAT_SCHEMA,
  );
  if (result instanceof Response) return result;

  const { reply, hasDrill, drill } = result.value;
  // Never trust coordinates outside the pitch, even with a schema.
  if (drill?.setup) {
    const clamp = (n: number) => Math.min(1, Math.max(0, Number.isFinite(n) ? n : 0.5));
    const p = (q: SchematicPoint) => ({ x: clamp(q?.x), y: clamp(q?.y) });
    drill.setup.cones = (drill.setup.cones ?? []).map(p).slice(0, 12);
    drill.setup.balls = (drill.setup.balls ?? []).map(p).slice(0, 4);
    drill.setup.players = (drill.setup.players ?? [])
      .map((q) => ({ ...p(q), label: String(q.label ?? '').slice(0, 4), team: (q.team === 'b' ? 'b' : 'a') as 'a' | 'b' }))
      .slice(0, 8);
    drill.setup.zones = (drill.setup.zones ?? []).map((q) => ({ ...p(q), w: clamp(q.w), h: clamp(q.h), label: String(q.label ?? '').slice(0, 24) })).slice(0, 4);
    drill.setup.arrows = (drill.setup.arrows ?? [])
      .map((a) => ({
        points: (a.points ?? []).map(p).slice(0, 8),
        style: (['run', 'pass', 'shot', 'dribble'].includes(a.style) ? a.style : 'run') as 'run' | 'pass' | 'shot' | 'dribble',
        label: String(a.label ?? '').slice(0, 20),
      }))
      .filter((a) => a.points.length >= 2)
      .slice(0, 6);
    drill.setup.labels = (drill.setup.labels ?? []).map((q) => ({ ...p(q), text: String(q.text ?? '').slice(0, 24) })).slice(0, 6);
    drill.steps = (drill.steps ?? []).slice(0, 8);
    drill.coachingPoints = (drill.coachingPoints ?? []).slice(0, 6);
    drill.equipment = (drill.equipment ?? []).slice(0, 8);
  }

  return json({
    reply: reply.slice(0, 4000),
    hasDrill: hasDrill === true,
    drill: hasDrill === true ? drill : null,
  });
}

/** Routes /api/coach, /api/plan and /api/chat. Returns null for any other path. */
export function route(pathname: string): ((request: Request, env: CoachEnv) => Promise<Response>) | null {
  if (pathname === '/api/coach') return handleCoach;
  if (pathname === '/api/plan') return handlePlan;
  if (pathname === '/api/chat') return handleChat;
  return null;
}
