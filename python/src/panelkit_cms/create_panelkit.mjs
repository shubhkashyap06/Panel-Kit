#!/usr/bin/env node
/**
 * create-panelkit: puts PanelKit on your own Firebase project and Vercel account in a few minutes.
 *
 *   npx create-panelkit my-cms
 *
 * What it does, asking before anything it cannot undo:
 *   1. Downloads PanelKit (or uses the checkout you run it in) and installs it.
 *   2. Firebase: signs you in, picks or creates a project, creates the web app and the Firestore
 *      database, and publishes the security rules.
 *   3. Vercel: signs you in, creates the project, stores the settings as encrypted environment
 *      variables, builds the dashboard and deploys everything as one site.
 *   4. Prints a one-time setup link where you create the owner account.
 *
 * No dependencies: only Node 20+, plus the firebase and vercel CLIs (run through npx if missing).
 * Secrets (the service-account key, the setup code) are never written to disk by this script.
 */
import { spawn, spawnSync } from 'node:child_process';
import { randomBytes } from 'node:crypto';
import { existsSync, mkdirSync, readFileSync, readdirSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { createInterface } from 'node:readline/promises';

const VERSION = '0.1.0';
const REPO = process.env.PANELKIT_REPO ?? 'shubhkashyap06/Panel-kit';
const WIN = process.platform === 'win32';

const HELP = `create-panelkit ${VERSION}: set up PanelKit on your own Firebase + Vercel

Usage
  npx create-panelkit [folder] [options]

Options
  --project <id>     Firebase project to use (default: choose or create one)
  --name <name>      Vercel project name (default: the folder name)
  --key <file>       Service-account key JSON you already downloaded
  --location <id>    Firestore location for a new database (default: nam5)
  --ref <branch>     PanelKit version to download (default: main)
  --dry-run          Show every step and command without changing anything
  -y, --yes          Accept the default answer to every question
  -h, --help         Show this help
  -v, --version      Show the version

Needs Node 20+. Free tiers: Firebase Spark (files are stored in Firestore) and Vercel Hobby
(Hobby is for non-commercial use; client work needs Vercel Pro or another host).`;

// ---------------------------------------------------------------- arguments

function parseArgs(argv) {
  const o = { location: 'nam5', ref: 'main', dryRun: false, yes: false };
  const rest = [];
  const takes = { '--project': 'project', '--name': 'name', '--key': 'key', '--location': 'location', '--ref': 'ref' };
  for (let i = 0; i < argv.length; i++) {
    const a = argv[i];
    const eq = a.startsWith('--') ? a.indexOf('=') : -1;
    const flag = eq > 0 ? a.slice(0, eq) : a;
    const inline = eq > 0 ? a.slice(eq + 1) : undefined;
    if (flag in takes) {
      const v = inline ?? argv[++i];
      if (!v || v.startsWith('-')) fail(`${flag} needs a value`);
      o[takes[flag]] = v;
    } else if (flag === '--dry-run') o.dryRun = true;
    else if (flag === '-y' || flag === '--yes') o.yes = true;
    else if (flag === '-h' || flag === '--help') o.help = true;
    else if (flag === '-v' || flag === '--version') o.version = true;
    else if (a.startsWith('-')) fail(`Unknown option ${a}. Run with --help to see the options.`);
    else rest.push(a);
  }
  if (rest.length > 1) fail('Give at most one folder.');
  o.dir = rest[0];
  return o;
}

// ---------------------------------------------------------------- output

const tty = process.stdout.isTTY && !process.env.NO_COLOR;
const paint = (code) => (s) => (tty ? `\x1b[${code}m${s}\x1b[0m` : String(s));
const bold = paint('1');
const dim = paint('2');
const green = paint('32');
const yellow = paint('33');
const red = paint('31');
const cyan = paint('36');

const log = (...a) => console.log(...a);
const info = (s) => log(`  ${s}`);
const ok = (s) => log(`  ${green('✓')} ${s}`);
const warn = (s) => log(`  ${yellow('!')} ${s}`);
let stepNo = 0;
const step = (title) => log(`\n${bold(cyan(`${++stepNo}.`))} ${bold(title)}`);

class Stop extends Error {}
function fail(msg) {
  throw new Stop(msg);
}

// ---------------------------------------------------------------- questions

let rl;
let opts;
const input = () => (rl ??= createInterface({ input: process.stdin, output: process.stdout }));

async function ask(question, def) {
  if ((opts.yes || opts.dryRun) && def !== undefined) {
    info(`${question} ${dim(`→ ${def || '(Enter)'}`)}`);
    return def;
  }
  const answer = (await input().question(`  ${question}${def ? dim(` (${def})`) : ''} `)).trim();
  return answer || def || '';
}

async function confirm(question, def = true) {
  const a = (await ask(`${question} ${def ? '[Y/n]' : '[y/N]'}`, def ? 'y' : 'n')).toLowerCase();
  return a.startsWith('y');
}

async function waitEnter(message) {
  if (opts.dryRun || opts.yes) return info(`${message} ${dim('(skipped)')}`);
  await input().question(`  ${message} ${dim('Press Enter when done.')} `);
}

function openUrl(url) {
  info(`Opening ${cyan(url)}`);
  if (opts.dryRun) return;
  try {
    const [cmd, args] = WIN ? ['cmd', ['/c', 'start', '""', url]] : process.platform === 'darwin' ? ['open', [url]] : ['xdg-open', [url]];
    spawn(cmd, args, { stdio: 'ignore', detached: true }).on('error', () => {}).unref();
  } catch {
    /* The address is printed above. */
  }
}

// ---------------------------------------------------------------- commands

/** Windows runs npm/firebase/vercel through cmd.exe, so arguments need quoting there. */
const quote = (a) => (WIN && /[\s"&|<>^()%!]/.test(a) ? `"${a.replace(/"/g, '""')}"` : a);

/**
 * Runs a command. `show` streams its output to the terminal; `interactive` hands it the terminal.
 * `input` is written to its stdin (used for secrets, so they never appear in a process list).
 */
function run(cmd, args, { cwd, input: stdin, show = false, interactive = false, allowFail = false, env, dry = '' } = {}) {
  const shown = [...cmd, ...args].join(' ');
  if (opts.dryRun) {
    const where = cwd ? `   (in ${path.relative(process.cwd(), cwd) || '.'})` : '';
    log(dim(`    $ ${shown}${stdin !== undefined ? ' < (value)' : ''}${where}`));
    return Promise.resolve({ code: 0, stdout: dry, stderr: '' });
  }
  if (show || interactive) log(dim(`    $ ${shown}`));
  return new Promise((resolve, reject) => {
    const [bin, ...pre] = cmd;
    const child = spawn(bin, [...pre, ...args].map(quote), {
      cwd,
      env: env ? { ...process.env, ...env } : process.env,
      shell: WIN,
      stdio: interactive ? 'inherit' : ['pipe', 'pipe', 'pipe'],
    });
    let stdout = '';
    let stderr = '';
    if (!interactive) {
      child.stdout.on('data', (d) => { stdout += d; if (show) process.stdout.write(d); });
      child.stderr.on('data', (d) => { stderr += d; if (show) process.stderr.write(d); });
      child.stdin.on('error', () => {});
      child.stdin.end(stdin ?? '');
    }
    child.on('error', (e) => reject(new Stop(`Could not run ${bin}: ${e.message}`)));
    child.on('close', (code) => {
      const r = { code: code ?? 1, stdout, stderr };
      if (r.code !== 0 && !allowFail) {
        const detail = show || interactive ? '' : `\n${(stderr || stdout).trim().split('\n').slice(-8).join('\n')}`;
        reject(new Stop(`This command failed:\n    ${shown}${detail}`));
      } else resolve(r);
    });
  });
}

/** firebase-tools prints JSON with --json; take the outermost object. */
function parseJson(text) {
  const start = text.indexOf('{');
  const end = text.lastIndexOf('}');
  if (start < 0 || end < start) return undefined;
  try {
    return JSON.parse(text.slice(start, end + 1));
  } catch {
    return undefined;
  }
}

function has(bin) {
  return spawnSync(bin, ['--version'], { shell: WIN, stdio: 'ignore' }).status === 0;
}

// ---------------------------------------------------------------- steps

const isCheckout = (d) =>
  ['api/package.json', 'dashboard/package.json', 'firebase/firebase.json', 'api/scripts/build-dashboard.mjs'].every((f) => existsSync(path.join(d, f)));

async function getSource() {
  step('Get PanelKit');
  const here = process.cwd();
  if (!opts.dir && isCheckout(here)) {
    ok(`Using this checkout: ${here}`);
    return here;
  }
  const dir = path.resolve(opts.dir ?? 'panelkit');
  if (isCheckout(dir)) {
    ok(`Using the existing copy in ${dir}`);
    return dir;
  }
  if (existsSync(dir) && readdirSync(dir).length) fail(`${dir} already exists and is not empty. Pick another folder.`);

  const url = `https://codeload.github.com/${REPO}/tar.gz/${encodeURIComponent(opts.ref)}`;
  info(`Downloading ${url}`);
  if (!opts.dryRun) {
    const res = await fetch(url).catch((e) => fail(`Could not download PanelKit: ${e.message}`));
    if (!res.ok) fail(`Could not download PanelKit (HTTP ${res.status}). Check --ref, or your connection.`);
    const tarball = path.join(tmpdir(), `panelkit-${randomBytes(4).toString('hex')}.tar.gz`);
    writeFileSync(tarball, Buffer.from(await res.arrayBuffer()));
    mkdirSync(dir, { recursive: true });
    try {
      await run(['tar'], ['-xzf', tarball, '-C', dir, '--strip-components=1']);
    } finally {
      rmSync(tarball, { force: true });
    }
    if (!isCheckout(dir)) fail('The download did not contain PanelKit. Check --ref.');
  }
  ok(`Downloaded to ${dir}`);
  return dir;
}

async function install(dir) {
  step('Install');
  if (!opts.dryRun && existsSync(path.join(dir, 'node_modules', '.bin'))) return ok('Already installed');
  await run(['npm'], ['install', '--no-audit', '--no-fund'], { cwd: dir, show: true });
  ok('Installed');
}

async function setupFirebase(dir) {
  step('Firebase');
  const fb = has('firebase') ? ['firebase'] : ['npx', '-y', 'firebase-tools@latest'];

  let list = await run(fb, ['projects:list', '--json'], { allowFail: true, dry: '{"result":[]}' });
  if (list.code !== 0 || !parseJson(list.stdout)?.result) {
    info('Sign in to Firebase (a browser window opens):');
    await run(fb, ['login'], { interactive: true });
    list = await run(fb, ['projects:list', '--json'], { dry: '{"result":[]}' });
  }
  const projects = parseJson(list.stdout)?.result ?? [];

  let projectId = opts.project;
  if (!projectId) {
    if (projects.length) {
      info('Your Firebase projects:');
      projects.slice(0, 30).forEach((p, i) => info(`  ${i + 1}. ${p.projectId}${p.displayName && p.displayName !== p.projectId ? dim(`  ${p.displayName}`) : ''}`));
    }
    const pick = await ask(projects.length ? 'Number of the project to use, or Enter for a new one:' : 'Press Enter to create a new Firebase project:', '');
    const n = Number(pick);
    if (pick && Number.isInteger(n) && projects[n - 1]) projectId = projects[n - 1].projectId;
    else if (pick && projects.some((p) => p.projectId === pick)) projectId = pick;
  }
  if (!projectId) {
    projectId = await ask('ID for the new project (lowercase letters, digits, dashes):', `panelkit-${randomBytes(3).toString('hex')}`);
    if (!/^[a-z][a-z0-9-]{4,28}[a-z0-9]$/.test(projectId)) fail('Project IDs are 6–30 characters: lowercase letters, digits and dashes, starting with a letter.');
    await run(fb, ['projects:create', projectId, '--display-name', 'PanelKit'], { show: true });
  }
  ok(`Project: ${projectId}`);
  const p = ['--project', projectId];

  // Web app (the dashboard signs in with it).
  const apps = parseJson((await run(fb, ['apps:list', 'WEB', ...p, '--json'], { dry: '{"result":[]}' })).stdout)?.result ?? [];
  let appId = (apps.find((a) => a.displayName === 'PanelKit') ?? apps[0])?.appId;
  if (!appId) {
    const created = await run(fb, ['apps:create', 'WEB', 'PanelKit', ...p, '--json'], { dry: '{"result":{"appId":"1:000:web:dry"}}' });
    appId = parseJson(created.stdout)?.result?.appId;
    if (!appId) fail('Firebase did not return the new web app.');
  }
  const sdk = parseJson((await run(fb, ['apps:sdkconfig', 'WEB', appId, ...p, '--json'], {
    dry: `{"result":{"sdkConfig":{"apiKey":"dry-run-key","appId":"${appId}","authDomain":"${projectId}.firebaseapp.com"}}}`,
  })).stdout)?.result;
  const web = sdk?.sdkConfig ?? parseJson(sdk?.fileContents ?? '');
  if (!web?.apiKey) fail('Could not read the web app config from Firebase.');
  ok('Web app ready');

  // Firestore database.
  const dbs = await run(fb, ['firestore:databases:list', ...p, '--json'], { allowFail: true, dry: '{"result":[]}' });
  const exists = (parseJson(dbs.stdout)?.result ?? []).some((d) => String(d.name ?? d).endsWith('/(default)'));
  if (exists) ok('Firestore database exists');
  else {
    const made = await run(fb, ['firestore:databases:create', '(default)', '--location', opts.location, ...p], { show: true, allowFail: true });
    if (made.code === 0) ok(`Firestore database created (${opts.location})`);
    else {
      warn('Firebase could not create the database automatically.');
      openUrl(`https://console.firebase.google.com/project/${projectId}/firestore`);
      await waitEnter('Click "Create database", choose Production mode and a location.');
    }
  }

  // Security rules and indexes, from the PanelKit checkout.
  await run(fb, ['deploy', '--only', 'firestore', ...p, '--non-interactive'], { cwd: path.join(dir, 'firebase'), show: true });
  ok('Security rules and indexes published');

  // Email/password sign-in. PanelKit's setup screen also tries to switch it on by itself.
  info('Turn on email sign-in (one-time, in the Firebase console):');
  openUrl(`https://console.firebase.google.com/project/${projectId}/authentication/providers`);
  await waitEnter('Click "Get started" if shown, then enable "Email/Password" and save.');

  // Service-account key: the server signs in to Firebase with it.
  let keyPath = opts.key;
  if (!keyPath) {
    info('The server needs a service-account key. In the page that opens, click "Generate new private key".');
    openUrl(`https://console.firebase.google.com/project/${projectId}/settings/serviceaccounts/adminsdk`);
    keyPath = await ask('Path of the downloaded key file (you can drag it here):', opts.dryRun ? '(key.json)' : undefined);
  }
  keyPath = keyPath.replace(/^["']|["']$/g, '').trim();
  let key = { project_id: projectId, client_email: `firebase-adminsdk@${projectId}.iam.gserviceaccount.com`, private_key: '(dry run)' };
  if (!opts.dryRun) {
    try {
      key = JSON.parse(readFileSync(keyPath, 'utf8'));
    } catch (e) {
      fail(`Could not read the key file ${keyPath}: ${e.message}`);
    }
    if (key.type !== 'service_account' || !key.client_email || !key.private_key) fail('That file is not a service-account key.');
    if (key.project_id !== projectId && !(await confirm(`That key belongs to "${key.project_id}", not "${projectId}". Use it anyway?`, false))) {
      fail('Download the key from the right project and run again.');
    }
  }
  ok('Key read (it stays in memory; nothing is written to disk)');
  return { projectId, web, key, keyPath };
}

async function setupVercel(dir, fire) {
  step('Vercel');
  warn('Vercel Hobby (free) is for non-commercial use. For client work, use Vercel Pro.');
  const vc = has('vercel') ? ['vercel'] : ['npx', '-y', 'vercel@latest'];
  const api = path.join(dir, 'api');

  const who = await run(vc, ['whoami'], { allowFail: true, dry: 'you' });
  if (who.code !== 0) {
    info('Sign in to Vercel:');
    await run(vc, ['login'], { interactive: true });
  }

  const suggested = path.basename(dir).toLowerCase().replace(/[^a-z0-9-]+/g, '-').replace(/^-+|-+$/g, '').slice(0, 90) || 'panelkit';
  const name = opts.name ?? (await ask('Vercel project name:', suggested === 'api' ? 'panelkit' : suggested));
  const linked = await run(vc, ['link', '--yes', '--project', name], { cwd: api, show: true, allowFail: true });
  if (linked.code !== 0) {
    await run(vc, ['project', 'add', name], { cwd: api, show: true });
    await run(vc, ['link', '--yes', '--project', name], { cwd: api, show: true });
  }
  ok(`Linked to Vercel project ${name}`);

  const setupToken = randomBytes(24).toString('base64url');
  const env = {
    FIREBASE_PROJECT_ID: fire.projectId,
    FIREBASE_CLIENT_EMAIL: fire.key.client_email,
    FIREBASE_PRIVATE_KEY: fire.key.private_key.replace(/\r?\n/g, '\\n'),
    FIREBASE_WEB_API_KEY: fire.web.apiKey,
    FIREBASE_WEB_APP_ID: fire.web.appId,
    FIREBASE_WEB_AUTH_DOMAIN: fire.web.authDomain ?? `${fire.projectId}.firebaseapp.com`,
    MEDIA_STORAGE: 'firestore',
    ALLOW_SELF_SERVE_SITES: 'false',
    SETUP_TOKEN: setupToken,
  };
  const secret = new Set(['FIREBASE_PRIVATE_KEY', 'SETUP_TOKEN']);
  for (const [k, v] of Object.entries(env)) {
    const extra = secret.has(k) ? ['--sensitive'] : [];
    const r = await run(vc, ['env', 'add', k, 'production', '--force', ...extra], { cwd: api, input: v, allowFail: true });
    if (r.code !== 0) {
      // Older CLIs: no --force/--sensitive. Remove and add again.
      await run(vc, ['env', 'rm', k, 'production', '--yes'], { cwd: api, allowFail: true });
      await run(vc, ['env', 'add', k, 'production'], { cwd: api, input: v });
    }
  }
  ok(`Settings stored in Vercel (${Object.keys(env).length} environment variables)`);

  // Build the dashboard here, into api/public, so the deployment carries it.
  await run(['node'], ['scripts/build-dashboard.mjs'], {
    cwd: api,
    show: true,
    env: {
      FIREBASE_PROJECT_ID: env.FIREBASE_PROJECT_ID,
      FIREBASE_WEB_API_KEY: env.FIREBASE_WEB_API_KEY,
      FIREBASE_WEB_APP_ID: env.FIREBASE_WEB_APP_ID,
      FIREBASE_WEB_AUTH_DOMAIN: env.FIREBASE_WEB_AUTH_DOMAIN,
    },
  });
  ok('Dashboard built');

  const deployed = await run(vc, ['deploy', '--prod', '--yes'], { cwd: api, show: true, dry: `https://${name}.vercel.app` });
  const all = `${deployed.stdout}\n${deployed.stderr}`;
  const aliased = all.match(/Aliased:\s*(https:\/\/[^\s[\]]+)/)?.[1];
  const urls = all.match(/https:\/\/[a-z0-9.-]+\.vercel\.app/gi) ?? [];
  // A production deployment's own long address is private by default; the project domain is public.
  let url = aliased ?? urls.find((u) => u === `https://${name}.vercel.app`) ?? `https://${name}.vercel.app`;
  url = (await ask('Production address of the dashboard:', url)).replace(/\/+$/, '');
  ok(`Deployed: ${url}`);
  return { url, setupToken };
}

async function verify(url) {
  if (opts.dryRun) return;
  for (let i = 0; i < 5; i++) {
    try {
      const res = await fetch(`${url}/v1/setup`, { signal: AbortSignal.timeout(15_000) });
      const data = (await res.json())?.data;
      if (res.ok && data) {
        if (!data.enabled) warn('The server does not see SETUP_TOKEN yet. Redeploy with: vercel deploy --prod (in the api folder).');
        else if (!data.needsSetup) warn('This Firebase project already has an owner. Sign in at the address above.');
        else ok('Server answers and is waiting for setup');
        return;
      }
    } catch {
      /* Try again: a new deployment can take a few seconds to answer. */
    }
    await new Promise((r) => setTimeout(r, 3000));
  }
  warn(`Could not reach ${url}/v1/setup yet. Open the link below in a minute.`);
}

// ---------------------------------------------------------------- main

async function main() {
  opts = parseArgs(process.argv.slice(2));
  if (opts.help) return log(HELP);
  if (opts.version) return log(VERSION);
  const major = Number(process.versions.node.split('.')[0]);
  if (major < 20) fail(`PanelKit needs Node 20 or newer (you have ${process.versions.node}).`);

  log(`\n${bold('PanelKit setup')}${opts.dryRun ? yellow('  (dry run: nothing will be changed)') : ''}`);
  log(dim('Your content lives in your own Firebase project; the dashboard and API run on your Vercel account.'));

  const dir = await getSource();
  await install(dir);
  const fire = await setupFirebase(dir);
  const { url, setupToken } = await setupVercel(dir, fire);
  await verify(url);

  step('Create your owner account');
  const link = `${url}/setup?token=${setupToken}`;
  info('Open this link (it works once, until the owner account exists; keep it private):');
  log(`\n    ${bold(link)}\n`);
  if (await confirm('Open it in your browser now?', true)) openUrl(link);

  if (fire.keyPath && !opts.dryRun && existsSync(fire.keyPath)) {
    if (await confirm(`Delete the downloaded key file (${fire.keyPath})? Vercel has a copy; a stray key is a risk.`, true)) {
      rmSync(fire.keyPath, { force: true });
      ok('Key file deleted');
    } else warn('Keep that key file somewhere safe, and never commit it.');
  }

  log(`\n${green(bold('Done.'))} Dashboard: ${cyan(url)}`);
  log(dim(`Redeploy after changes:  cd "${path.join(dir, 'api')}" && vercel deploy --prod`));
  log(dim('Use your own domain: add it in Vercel → Project → Domains, then redeploy.'));
}

main()
  .catch((err) => {
    if (err instanceof Stop) console.error(`\n  ${red('✗')} ${err.message}\n`);
    else console.error(err);
    process.exitCode = 1;
  })
  .finally(() => rl?.close());
