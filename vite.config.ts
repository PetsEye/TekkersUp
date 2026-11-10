import { defineConfig, loadEnv, type Plugin } from 'vite';
import react from '@vitejs/plugin-react';
import { route } from './server/coach.ts';

/** Serves /api/coach and /api/plan from the dev server so the web app and iOS simulator can use the AI coach locally. */
function coachApi(env: Record<string, string>): Plugin {
  return {
    name: 'tekkersup-coach-api',
    configureServer(server) {
      server.middlewares.use(async (req, res, next) => {
        const pathname = (req.url ?? '').split('?')[0];
        const handler = route(pathname);
        if (!handler) return next();
        const chunks: Buffer[] = [];
        for await (const chunk of req) chunks.push(chunk as Buffer);
        const request = new Request(`http://localhost${pathname}`, {
          method: req.method,
          headers: req.headers as Record<string, string>,
          body: req.method === 'POST' ? Buffer.concat(chunks) : undefined,
        });
        try {
          const response = await handler(request, env);
          res.statusCode = response.status;
          response.headers.forEach((value, key) => res.setHeader(key, value));
          res.end(await response.text());
        } catch (error) {
          server.config.logger.error(`[coach] ${error instanceof Error ? error.stack : String(error)}`);
          res.statusCode = 500;
          res.end(JSON.stringify({ error: 'Coach crashed' }));
        }
      });
    },
  };
}

export default defineConfig(({ mode }) => {
  // Loads ANTHROPIC_API_KEY / COACH_MODEL from .env.local (all keys, not only VITE_*), server-side only.
  const env = { ...process.env, ...loadEnv(mode, process.cwd(), '') } as Record<string, string>;
  return {
    plugins: [react(), coachApi(env)],
    // Listen on the LAN too, so a real phone can reach the dev server.
    server: { host: true },
  };
});
