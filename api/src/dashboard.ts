import { existsSync } from 'node:fs';
import path from 'node:path';
import express, { type Express, type NextFunction, type Request, type Response } from 'express';

/**
 * Serving the dashboard from the API, so one deployment (one address) runs all of PanelKit.
 * `npm run vercel-build` (api/scripts/build-dashboard.mjs) builds the dashboard into api/public.
 * Vercel's CDN serves those files directly; requests that reach the function (dashboard page
 * addresses such as /s/my-site/live, or any host without a CDN) are handled here.
 */

/** Where the built dashboard is, if it exists: api/public (or $PANELKIT_DASHBOARD_DIR). */
export function findDashboardDir(env: NodeJS.ProcessEnv = process.env): string | undefined {
  const candidates = [
    env.PANELKIT_DASHBOARD_DIR,
    path.join(process.cwd(), 'public'),
    path.join(process.cwd(), 'api', 'public'),
  ].filter((p): p is string => !!p);
  return candidates.find((dir) => existsSync(path.join(dir, 'index.html')));
}

/** Content Security Policy for the dashboard (same as the Firebase Hosting config). */
export const DASHBOARD_CSP = {
  defaultSrc: ["'self'"],
  scriptSrc: ["'self'", 'https://apis.google.com'],
  styleSrc: ["'self'", "'unsafe-inline'"],
  imgSrc: ["'self'", 'data:', 'blob:', 'https:'],
  fontSrc: ["'self'", 'data:'],
  connectSrc: ["'self'", 'https:'],
  // The live editor frames the client's own website.
  frameSrc: ['https:', 'http://localhost:*', 'http://127.0.0.1:*'],
  objectSrc: ["'none'"],
  baseUri: ["'self'"],
  formAction: ["'self'"],
  frameAncestors: ["'none'"],
};

const API_PATH = /^\/(v1|health)(\/|$)/;

export function serveDashboard(app: Express, dir: string) {
  app.use(express.static(dir, {
    index: 'index.html',
    setHeaders(res, file) {
      const name = path.basename(file);
      if (name === 'index.html') res.setHeader('Cache-Control', 'no-cache');
      else if (name === 'embed.js') {
        res.setHeader('Cache-Control', 'public, max-age=300');
        res.setHeader('Access-Control-Allow-Origin', '*');
      } else if (file.includes(`${path.sep}assets${path.sep}`)) {
        res.setHeader('Cache-Control', 'public, max-age=31536000, immutable');
      }
    },
  }));

  // Dashboard page addresses (no file extension) all load the single-page app.
  const indexFile = path.join(dir, 'index.html');
  app.use((req: Request, res: Response, next: NextFunction) => {
    if (req.method !== 'GET' && req.method !== 'HEAD') return next();
    if (API_PATH.test(req.path) || path.extname(req.path)) return next();
    res.setHeader('Cache-Control', 'no-cache');
    res.sendFile(indexFile);
  });
}
