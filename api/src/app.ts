import cors from 'cors';
import express, { type NextFunction, type Request, type Response } from 'express';
import rateLimit from 'express-rate-limit';
import helmet from 'helmet';
import { DASHBOARD_CSP, serveDashboard } from './dashboard.js';
import type { Deps } from './deps.js';
import { HttpError } from './lib/errors.js';
import { authenticate } from './middleware/auth.js';
import { adminRouter } from './routes/admin.js';
import { publicRouter } from './routes/public.js';
import { setupRouter } from './routes/setup.js';

export interface AppOptions {
  /** Folder with the built dashboard (index.html). When set, the API also serves the dashboard. */
  dashboardDir?: string;
}

export function createApp(deps: Deps, options: AppOptions = {}) {
  const app = express();
  app.disable('x-powered-by');
  app.set('trust proxy', 1); // Vercel sits in front; needed for correct client IPs in rate limiting.

  app.use(helmet({
    crossOriginResourcePolicy: { policy: 'cross-origin' },
    contentSecurityPolicy: { useDefaults: false, directives: DASHBOARD_CSP },
    frameguard: { action: 'deny' },
  }));
  app.use(express.json({ limit: '1mb' }));

  app.get('/health', (_req, res) => { res.json({ ok: true }); });

  /* Public, read-only content API for websites. */
  app.use(
    '/v1/sites',
    rateLimit({ windowMs: 60_000, limit: 600, standardHeaders: 'draft-7', legacyHeaders: false }),
    publicRouter(deps),
  );

  const dashboardCors = cors({
    origin: (origin, cb) => cb(null, !origin || deps.config.dashboardOrigins.includes(origin)),
    methods: ['GET', 'POST', 'PUT', 'PATCH', 'DELETE'],
    allowedHeaders: ['Authorization', 'Content-Type'],
    maxAge: 600,
  });
  const noStore = (_req: Request, res: Response, next: NextFunction) => { res.setHeader('Cache-Control', 'no-store'); next(); };

  /* First-run setup (creates the first owner). Strictly rate-limited; closed once an admin exists. */
  app.use(
    '/v1/setup',
    dashboardCors,
    rateLimit({ windowMs: 15 * 60_000, limit: 20, standardHeaders: 'draft-7', legacyHeaders: false }),
    noStore,
    setupRouter(deps),
  );

  /* Admin API for the dashboard. Locked to dashboard origins + Firebase auth. */
  app.use(
    '/v1/admin',
    dashboardCors,
    rateLimit({ windowMs: 60_000, limit: 300, standardHeaders: 'draft-7', legacyHeaders: false }),
    noStore,
    authenticate(deps),
    adminRouter(deps),
  );

  if (options.dashboardDir) serveDashboard(app, options.dashboardDir);

  app.use((_req, res) => {
    res.status(404).json({ error: { code: 'not_found', message: 'No such endpoint' } });
  });

  // eslint-disable-next-line @typescript-eslint/no-unused-vars
  app.use((err: unknown, _req: Request, res: Response, _next: NextFunction) => {
    if (err instanceof HttpError) {
      res.status(err.status).json({ error: { code: err.code, message: err.message, details: err.details } });
      return;
    }
    const e = err as { type?: string; status?: number };
    if (e?.type === 'entity.parse.failed') {
      res.status(400).json({ error: { code: 'bad_json', message: 'Request body is not valid JSON' } });
      return;
    }
    if (e?.type === 'entity.too.large') {
      res.status(413).json({ error: { code: 'too_large', message: 'Request body is too large' } });
      return;
    }
    console.error(err);
    res.status(500).json({ error: { code: 'internal', message: 'Something went wrong. Please try again.' } });
  });

  return app;
}
