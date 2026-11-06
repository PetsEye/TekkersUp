import { handleCoach, type CoachEnv } from './coach.ts';

/**
 * Cloudflare Worker entry. Deploy with `npx wrangler deploy` (see server/wrangler.toml) and set the key with
 * `npx wrangler secret put ANTHROPIC_API_KEY`.
 */
export default {
  async fetch(request: Request, env: CoachEnv): Promise<Response> {
    const url = new URL(request.url);
    if (url.pathname === '/api/coach') return handleCoach(request, env);
    return new Response('Not found', { status: 404 });
  },
};
