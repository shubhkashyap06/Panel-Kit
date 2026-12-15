import request from 'supertest';
import { beforeEach, describe, expect, it } from 'vitest';
import { createApp } from '../src/app.js';
import type { Config } from '../src/deps.js';
import { configFromEnv } from '../src/deps.js';
import { MemoryBlobs, MemoryIdentity, MemoryStore } from '../src/lib/memory.js';

const TOKEN = 'a-long-random-setup-token-1234';
const base: Config = {
  dashboardOrigins: ['https://dash.test'], dashboardUrl: 'https://dash.test', allowSelfServeSites: false,
  maxUploadBytes: 1024, publicCacheSeconds: 10, publicApiUrl: 'https://api.test', maxStorageBytes: 1024,
};

let store: MemoryStore;
let identity: MemoryIdentity;
const make = (config: Partial<Config> = {}) => {
  store = new MemoryStore();
  identity = new MemoryIdentity();
  return createApp({ store, identity, blobs: new MemoryBlobs(), config: { ...base, setupToken: TOKEN, ...config } });
};
const owner = { token: TOKEN, name: 'Asha', email: 'Asha@School.test', password: 'correct-horse-9' };

describe('first-run setup', () => {
  let app: ReturnType<typeof createApp>;
  beforeEach(() => { app = make(); });

  it('reports that a fresh install needs setup', async () => {
    const res = await request(app).get('/v1/setup').expect(200);
    expect(res.body.data).toEqual({ needsSetup: true, enabled: true });
    expect(res.headers['cache-control']).toBe('no-store');
  });

  it('creates the first owner with the right code, then closes', async () => {
    const res = await request(app).post('/v1/setup').send(owner).expect(201);
    expect(res.body.data).toEqual({ email: 'asha@school.test' });
    const uid = identity.users.get('asha@school.test')!;
    expect(await store.isPlatformAdmin(uid)).toBe(true);
    expect(identity.passwords.get('asha@school.test')).toBe('correct-horse-9');
    expect(identity.signInPrepared).toBe(true); // public sign-up switched off

    expect((await request(app).get('/v1/setup')).body.data.needsSetup).toBe(false);
    const again = await request(app).post('/v1/setup').send({ ...owner, email: 'mallory@evil.test' }).expect(409);
    expect(again.body.error.code).toBe('conflict');
    expect(identity.users.has('mallory@evil.test')).toBe(false);
  });

  it('rejects a wrong setup code and creates nothing', async () => {
    const res = await request(app).post('/v1/setup').send({ ...owner, token: 'guess' }).expect(403);
    expect(res.body.error.message).toMatch(/setup code/);
    expect(await store.hasPlatformAdmins()).toBe(false);
    expect(identity.users.size).toBe(0);
  });

  it('stays locked when no SETUP_TOKEN is configured', async () => {
    app = make({ setupToken: undefined });
    expect((await request(app).get('/v1/setup')).body.data).toEqual({ needsSetup: true, enabled: false });
    const res = await request(app).post('/v1/setup').send(owner).expect(403);
    expect(res.body.error.message).toMatch(/SETUP_TOKEN/);
    expect(await store.hasPlatformAdmins()).toBe(false);
  });

  it('is closed when an admin already exists', async () => {
    store.platformAdmins.add('u-existing');
    expect((await request(app).get('/v1/setup')).body.data.needsSetup).toBe(false);
    await request(app).post('/v1/setup').send(owner).expect(409);
  });

  it('validates the form', async () => {
    const short = await request(app).post('/v1/setup').send({ ...owner, password: 'short' }).expect(400);
    expect(short.body.error.message).toMatch(/8 characters/);
    await request(app).post('/v1/setup').send({ ...owner, email: 'nope' }).expect(400);
    await request(app).post('/v1/setup').send({ password: 'x' }).expect(400);
  });

  it('keeps public sign-up on when self-serve sites are enabled', async () => {
    app = make({ allowSelfServeSites: true });
    await request(app).post('/v1/setup').send(owner).expect(201);
    expect(identity.signInPrepared).toBe(false);
  });
});

describe('SETUP_TOKEN config', () => {
  it('ignores short, guessable codes', () => {
    expect(configFromEnv({ SETUP_TOKEN: 'short' }).setupToken).toBeUndefined();
    expect(configFromEnv({}).setupToken).toBeUndefined();
    expect(configFromEnv({ SETUP_TOKEN: ` ${TOKEN} ` }).setupToken).toBe(TOKEN);
  });
});
