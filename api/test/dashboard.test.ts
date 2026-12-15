import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
import request from 'supertest';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { createApp } from '../src/app.js';
import { findDashboardDir } from '../src/dashboard.js';
import type { Config } from '../src/deps.js';
import { configFromEnv } from '../src/deps.js';
import { MemoryBlobs, MemoryIdentity, MemoryStore } from '../src/lib/memory.js';

const config: Config = {
  dashboardOrigins: ['https://dash.test'], dashboardUrl: 'https://dash.test', allowSelfServeSites: false,
  maxUploadBytes: 1024, publicCacheSeconds: 10, publicApiUrl: 'https://api.test', maxStorageBytes: 1024,
};

let dir: string;
let app: ReturnType<typeof createApp>;

beforeAll(() => {
  dir = mkdtempSync(path.join(tmpdir(), 'pk-dash-'));
  writeFileSync(path.join(dir, 'index.html'), '<!doctype html><title>PanelKit</title>');
  writeFileSync(path.join(dir, 'embed.js'), 'console.log(1)');
  mkdirSync(path.join(dir, 'assets'));
  writeFileSync(path.join(dir, 'assets', 'app-123.js'), 'x');
  app = createApp({ store: new MemoryStore(), identity: new MemoryIdentity(), blobs: new MemoryBlobs(), config }, { dashboardDir: dir });
});
afterAll(() => rmSync(dir, { recursive: true, force: true }));

describe('dashboard served by the API', () => {
  it('serves the app at / and at dashboard page addresses', async () => {
    for (const p of ['/', '/login', '/s/my-site/live', '/s/my-site/c/news/abc']) {
      const res = await request(app).get(p).expect(200);
      expect(res.text).toContain('<title>PanelKit</title>');
      expect(res.headers['cache-control']).toBe('no-cache');
    }
  });

  it('sends the dashboard security headers', async () => {
    const res = await request(app).get('/s/x/live').expect(200);
    expect(res.headers['content-security-policy']).toContain("frame-ancestors 'none'");
    expect(res.headers['content-security-policy']).toContain('frame-src https:');
    expect(res.headers['x-frame-options']).toBe('DENY');
  });

  it('serves files with the right caching', async () => {
    const embed = await request(app).get('/embed.js').expect(200);
    expect(embed.headers['access-control-allow-origin']).toBe('*');
    expect(embed.headers['cache-control']).toBe('public, max-age=300');
    const asset = await request(app).get('/assets/app-123.js').expect(200);
    expect(asset.headers['cache-control']).toContain('immutable');
  });

  it('never answers API paths or missing files with the app', async () => {
    await request(app).get('/health').expect(200, { ok: true });
    const api = await request(app).get('/v1/nope').expect(404);
    expect(api.body.error.code).toBe('not_found');
    await request(app).get('/v1/admin/me').expect(401);
    await request(app).get('/assets/missing.js').expect(404);
    await request(app).post('/s/x/live').expect(404);
  });

  it('finds the built dashboard folder', () => {
    expect(findDashboardDir({ PANELKIT_DASHBOARD_DIR: dir })).toBe(dir);
    expect(findDashboardDir({ PANELKIT_DASHBOARD_DIR: path.join(dir, 'nope') })).not.toBe(path.join(dir, 'nope'));
  });
});

describe('config on Vercel', () => {
  it('defaults the dashboard and public API address to the deployment', () => {
    const c = configFromEnv({ VERCEL_PROJECT_PRODUCTION_URL: 'my-cms.vercel.app' });
    expect(c.dashboardUrl).toBe('https://my-cms.vercel.app');
    expect(c.publicApiUrl).toBe('https://my-cms.vercel.app');
    expect(c.dashboardOrigins).toEqual(['https://my-cms.vercel.app']);
  });

  it('keeps explicit settings and adds the deployment address once', () => {
    const c = configFromEnv({
      VERCEL_PROJECT_PRODUCTION_URL: 'my-cms.vercel.app',
      DASHBOARD_URL: 'https://admin.example.com/',
      DASHBOARD_ORIGINS: 'https://admin.example.com, https://my-cms.vercel.app',
    });
    expect(c.dashboardUrl).toBe('https://admin.example.com');
    expect(c.dashboardOrigins).toEqual(['https://admin.example.com', 'https://my-cms.vercel.app']);
  });

  it('still defaults to localhost for local development', () => {
    const c = configFromEnv({});
    expect(c.dashboardUrl).toBe('http://localhost:5173');
    expect(c.publicApiUrl).toBe('http://localhost:4000');
  });
});
