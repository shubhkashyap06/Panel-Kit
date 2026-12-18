#!/usr/bin/env node
/**
 * One-command local demo: Firebase emulators + seeded sample site + API + dashboard.
 * No real Firebase project or credentials are used.
 *
 *   npm run demo        → open http://localhost:5173
 *   sign in with demo@panelkit.test / demo-panelkit-2026 (emulator-only account)
 *
 * Requires the Firebase CLI (npm i -g firebase-tools) and Java 25+ for the emulators (Firebase CLI 16 needs it).
 * Note: media uploads need real Cloud Storage signed URLs, so they are disabled in the demo.
 */
import { spawn } from 'node:child_process';
import net from 'node:net';
import { fileURLToPath } from 'node:url';
import path from 'node:path';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const isWin = process.platform === 'win32';

const emulatorEnv = {
  FIREBASE_PROJECT_ID: 'demo-panelkit',
  GCLOUD_PROJECT: 'demo-panelkit',
  FIREBASE_STORAGE_BUCKET: 'demo-panelkit.appspot.com',
  FIRESTORE_EMULATOR_HOST: '127.0.0.1:8080',
  FIREBASE_AUTH_EMULATOR_HOST: '127.0.0.1:9099',
  FIREBASE_STORAGE_EMULATOR_HOST: '127.0.0.1:9199',
};

const apiEnv = {
  ...emulatorEnv,
  PORT: '4000',
  DASHBOARD_URL: 'http://localhost:5173',
  DASHBOARD_ORIGINS: 'http://localhost:5173,http://127.0.0.1:5173',
  ALLOW_SELF_SERVE_SITES: 'false',
  PUBLIC_CACHE_SECONDS: '0',
};

const dashboardEnv = {
  VITE_FIREBASE_API_KEY: 'demo-api-key',
  VITE_FIREBASE_AUTH_DOMAIN: 'localhost',
  VITE_FIREBASE_PROJECT_ID: 'demo-panelkit',
  VITE_FIREBASE_APP_ID: 'demo',
  VITE_USE_EMULATORS: 'true',
  VITE_API_URL: 'http://localhost:4000',
};

const children = [];
function run(name, cmd, args, cwd, env = {}) {
  const child = spawn(cmd, args, { cwd, env: { ...process.env, ...env }, shell: isWin, stdio: ['ignore', 'pipe', 'pipe'] });
  const tag = `[${name}]`.padEnd(11);
  const out = (buf) => buf.toString().split(/\r?\n/).filter(Boolean).forEach((l) => console.log(tag, l));
  child.stdout.on('data', out);
  child.stderr.on('data', out);
  children.push(child);
  return child;
}

function waitForPort(port, timeoutMs = 90_000) {
  const start = Date.now();
  return new Promise((resolve, reject) => {
    const attempt = () => {
      const sock = net.connect(port, '127.0.0.1');
      sock.once('connect', () => { sock.destroy(); resolve(); });
      sock.once('error', () => {
        sock.destroy();
        if (Date.now() - start > timeoutMs) reject(new Error(`Timed out waiting for port ${port}`));
        else setTimeout(attempt, 500);
      });
    };
    attempt();
  });
}

function shutdown(code = 0) {
  for (const c of children) {
    if (c.exitCode !== null) continue;
    if (isWin) spawn('taskkill', ['/pid', String(c.pid), '/T', '/F'], { stdio: 'ignore' });
    else c.kill('SIGINT');
  }
  setTimeout(() => process.exit(code), 1500);
}
process.on('SIGINT', () => shutdown(0));
process.on('SIGTERM', () => shutdown(0));

console.log('Starting Firebase emulators…');
run('emulators', 'firebase', ['emulators:start', '--only', 'auth,firestore,storage', '--project', 'demo-panelkit'], path.join(root, 'firebase'));

try {
  await Promise.all([waitForPort(8080), waitForPort(9099)]);
} catch (e) {
  console.error(String(e), '\nIs the Firebase CLI installed (npm i -g firebase-tools) and Java available?');
  shutdown(1);
}

console.log('Seeding demo data…');
const seed = run('seed', 'npx', ['tsx', 'scripts/seed-demo.ts'], path.join(root, 'api'), emulatorEnv);
const seedCode = await new Promise((r) => seed.on('exit', r));
if (seedCode !== 0) { console.error('Seeding failed.'); shutdown(1); }

run('api', 'npx', ['tsx', 'watch', 'src/server.ts'], path.join(root, 'api'), apiEnv);
run('dashboard', 'npx', ['vite', '--port', '5173', '--strictPort'], path.join(root, 'dashboard'), dashboardEnv);

await waitForPort(5173).catch(() => {});
console.log('\n  PanelKit demo is running → http://localhost:5173');
console.log('  Sign in: demo@panelkit.test / demo-panelkit-2026   (Ctrl+C to stop)\n');
