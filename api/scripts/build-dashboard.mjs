#!/usr/bin/env node
/**
 * Builds the embed script and the dashboard, and copies the dashboard into api/public, so a single
 * API deployment serves everything (Vercel's CDN serves api/public; the API serves the rest).
 *
 * Runs as part of `npm run vercel-build`. The dashboard calls the API on its own address, and its
 * Firebase web config comes from these variables (set them on the hosting project):
 *   FIREBASE_PROJECT_ID, FIREBASE_WEB_API_KEY, FIREBASE_WEB_APP_ID   (FIREBASE_WEB_AUTH_DOMAIN optional)
 * VITE_* variables, if set, take precedence. PANELKIT_DASHBOARD=false skips this step (API only).
 */
import { execSync } from 'node:child_process';
import { cpSync, existsSync, readdirSync, rmSync, writeFileSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const apiDir = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const root = path.resolve(apiDir, '..');
const out = path.join(apiDir, 'public');
const env = process.env;

if (env.PANELKIT_DASHBOARD === 'false') {
  console.log('build-dashboard: PANELKIT_DASHBOARD=false, serving the API only');
  process.exit(0);
}
if (!existsSync(path.join(root, 'dashboard', 'package.json'))) {
  // Deployed from the api folder alone (e.g. `vercel deploy` inside api/): keep what is in public/.
  console.log(`build-dashboard: no dashboard source next to the API; ${existsSync(path.join(out, 'index.html')) ? 'using the prebuilt one in public/' : 'serving the API only'}`);
  process.exit(0);
}

const projectId = env.VITE_FIREBASE_PROJECT_ID ?? env.FIREBASE_PROJECT_ID ?? '';
const buildEnv = {
  ...env,
  VITE_API_URL: env.VITE_API_URL ?? '', // same address as the dashboard
  VITE_BASE_PATH: env.VITE_BASE_PATH ?? '',
  VITE_FIREBASE_PROJECT_ID: projectId,
  VITE_FIREBASE_API_KEY: env.VITE_FIREBASE_API_KEY ?? env.FIREBASE_WEB_API_KEY ?? '',
  VITE_FIREBASE_APP_ID: env.VITE_FIREBASE_APP_ID ?? env.FIREBASE_WEB_APP_ID ?? '',
  VITE_FIREBASE_AUTH_DOMAIN: env.VITE_FIREBASE_AUTH_DOMAIN ?? env.FIREBASE_WEB_AUTH_DOMAIN ?? (projectId ? `${projectId}.firebaseapp.com` : ''),
};
if (!buildEnv.VITE_FIREBASE_API_KEY || !projectId) {
  console.warn('build-dashboard: FIREBASE_WEB_API_KEY / FIREBASE_PROJECT_ID are not set; the dashboard will show setup instructions');
}

const run = (cmd) => execSync(cmd, { cwd: root, env: buildEnv, stdio: 'inherit' });
// A Git-connected Vercel project with Root Directory "api" installs only the API's packages:
// install the workspace (with its build tools) first.
if (!existsSync(path.join(root, 'node_modules', 'vite')) && !existsSync(path.join(root, 'dashboard', 'node_modules', 'vite'))) {
  run('npm ci --include=dev --no-audit --no-fund');
}
run('npm run build -w embed');
run('npm run build -w dashboard');

// Replace the previous build, keep robots.txt (search engines stay out of the dashboard).
for (const name of readdirSync(out, { withFileTypes: true })) {
  if (name.name !== 'robots.txt') rmSync(path.join(out, name.name), { recursive: true, force: true });
}
cpSync(path.join(root, 'dashboard', 'dist'), out, { recursive: true });
writeFileSync(path.join(out, 'robots.txt'), 'User-agent: *\nDisallow: /\n');
console.log('build-dashboard: dashboard copied to api/public');
