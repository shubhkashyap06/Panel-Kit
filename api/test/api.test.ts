import request from 'supertest';
import { beforeEach, describe, expect, it } from 'vitest';
import { createApp } from '../src/app.js';
import type { Config, Deps } from '../src/deps.js';
import { MemoryBlobs, MemoryIdentity, MemoryStore } from '../src/lib/memory.js';

const config: Config = {
  dashboardOrigins: ['https://dash.test'],
  dashboardUrl: 'https://dash.test',
  allowSelfServeSites: false,
  maxUploadBytes: 5 * 1024 * 1024,
  publicCacheSeconds: 10,
  publicApiUrl: 'https://api.example.test',
  maxStorageBytes: 4 * 1024 * 1024,
};

let store: MemoryStore;
let identity: MemoryIdentity;
let blobs: MemoryBlobs;
let app: ReturnType<typeof createApp>;

const ADMIN = 'tok-admin';
const ALICE = 'tok-alice'; // owner of site-a
const BOB = 'tok-bob'; // editor of site-a
const MALLORY = 'tok-mallory'; // owner of site-b only

const as = (token: string) => ({ Authorization: `Bearer ${token}` });

const newsType = {
  id: 'news',
  name: 'News',
  kind: 'collection',
  fields: [
    { key: 'title', label: 'Title', type: 'text', required: true },
    { key: 'body', label: 'Body', type: 'richtext' },
    { key: 'link', label: 'Link', type: 'link' },
  ],
};

beforeEach(async () => {
  store = new MemoryStore();
  identity = new MemoryIdentity();
  blobs = new MemoryBlobs();
  const deps: Deps = { store, identity, blobs, config };
  app = createApp(deps);

  identity.addUser(ADMIN, { uid: 'u-admin', email: 'admin@test.dev' });
  identity.addUser(ALICE, { uid: 'u-alice', email: 'alice@test.dev' });
  identity.addUser(BOB, { uid: 'u-bob', email: 'bob@test.dev' });
  identity.addUser(MALLORY, { uid: 'u-mallory', email: 'mallory@test.dev' });
  store.platformAdmins.add('u-admin');

  const at = new Date().toISOString();
  const site = (id: string, ownerUid: string) => ({
    id, name: id, allowedOrigins: [`https://${id}.test`], ownerUid, plan: 'free' as const, createdAt: at, updatedAt: at,
  });
  await store.createSite(site('site-a', 'u-alice'), { uid: 'u-alice', email: 'alice@test.dev', role: 'owner', addedAt: at });
  await store.putMember('site-a', { uid: 'u-bob', email: 'bob@test.dev', role: 'editor', addedAt: at });
  await store.createSite(site('site-b', 'u-mallory'), { uid: 'u-mallory', email: 'mallory@test.dev', role: 'owner', addedAt: at });
  await request(app).post('/v1/admin/sites/site-a/types').set(as(ALICE)).send(newsType).expect(201);
});

async function createEntry(data: Record<string, unknown>, token = BOB) {
  const res = await request(app).post('/v1/admin/sites/site-a/types/news/entries').set(as(token)).send({ data });
  expect(res.status).toBe(201);
  return res.body.data as { id: string; updatedAt: string };
}

describe('authentication', () => {
  it('rejects admin calls without a token', async () => {
    await request(app).get('/v1/admin/sites').expect(401);
  });

  it('rejects an invalid token', async () => {
    await request(app).get('/v1/admin/sites').set(as('nope')).expect(401);
  });
});

describe('tenant isolation', () => {
  it('lists only the sites a user belongs to', async () => {
    const res = await request(app).get('/v1/admin/sites').set(as(BOB)).expect(200);
    expect(res.body.data.map((s: { id: string }) => s.id)).toEqual(['site-a']);
  });

  it('hides other tenants behind a 404', async () => {
    await request(app).get('/v1/admin/sites/site-a').set(as(MALLORY)).expect(404);
    await request(app).get('/v1/admin/sites/site-a/types/news/entries').set(as(MALLORY)).expect(404);
    await request(app).post('/v1/admin/sites/site-a/types/news/entries').set(as(MALLORY)).send({ data: { title: 'x' } }).expect(404);
  });

  it('cannot reach another tenant entry even with its ID', async () => {
    const e = await createEntry({ title: 'Secret' });
    await request(app).get(`/v1/admin/sites/site-b/entries/${e.id}`).set(as(MALLORY)).expect(404);
  });

  it('lets platform admins see everything', async () => {
    const res = await request(app).get('/v1/admin/sites').set(as(ADMIN)).expect(200);
    expect(res.body.data).toHaveLength(2);
  });
});

describe('roles', () => {
  it('editors cannot change the schema', async () => {
    await request(app).post('/v1/admin/sites/site-a/types').set(as(BOB))
      .send({ ...newsType, id: 'events' }).expect(403);
  });

  it('editors cannot invite members', async () => {
    await request(app).post('/v1/admin/sites/site-a/members').set(as(BOB)).send({ email: 'x@test.dev' }).expect(403);
  });

  it('only platform admins create sites when self-serve is off', async () => {
    await request(app).post('/v1/admin/sites').set(as(ALICE)).send({ id: 'new-site', name: 'New' }).expect(403);
    const res = await request(app).post('/v1/admin/sites').set(as(ADMIN))
      .send({ id: 'new-site', name: 'New', starter: 'school' }).expect(201);
    expect(res.body.data.role).toBe('owner');
    const types = await request(app).get('/v1/admin/sites/new-site/types').set(as(ADMIN)).expect(200);
    expect(types.body.data.length).toBeGreaterThan(3);
  });

  it('prevents removing the last owner', async () => {
    await request(app).delete('/v1/admin/sites/site-a/members/u-alice').set(as(ALICE)).expect(400);
    await request(app).patch('/v1/admin/sites/site-a/members/u-alice').set(as(ALICE)).send({ role: 'editor' }).expect(400);
  });

  it('invites a new member and returns a setup link', async () => {
    const res = await request(app).post('/v1/admin/sites/site-a/members').set(as(ALICE))
      .send({ email: 'New.Person@Test.dev', role: 'editor' }).expect(201);
    expect(res.body.data.email).toBe('new.person@test.dev');
    expect(res.body.setupLink).toMatch(/^https:/);
  });
});

describe('publishing', () => {
  it('drafts are never served publicly', async () => {
    await createEntry({ title: 'Draft only' });
    const res = await request(app).get('/v1/sites/site-a/content/news').expect(200);
    expect(res.body.data).toEqual([]);
  });

  it('publish makes content public and records a version', async () => {
    const e = await createEntry({ title: 'Hello' });
    await request(app).post(`/v1/admin/sites/site-a/entries/${e.id}/publish`).set(as(BOB)).send({}).expect(200);

    const pub = await request(app).get('/v1/sites/site-a/content/news').expect(200);
    expect(pub.body.data[0]).toMatchObject({ id: e.id, title: 'Hello' });
    expect(pub.headers['cache-control']).toContain('s-maxage=10');

    const versions = await request(app).get(`/v1/admin/sites/site-a/entries/${e.id}/versions`).set(as(BOB)).expect(200);
    expect(versions.body.data).toHaveLength(1);
  });

  it('later draft edits do not leak until published again', async () => {
    const e = await createEntry({ title: 'v1' });
    const published = await request(app).post(`/v1/admin/sites/site-a/entries/${e.id}/publish`).set(as(BOB)).send({}).expect(200);
    await request(app).patch(`/v1/admin/sites/site-a/entries/${e.id}`).set(as(BOB))
      .send({ data: { title: 'v2 draft' }, expectedUpdatedAt: published.body.data.updatedAt }).expect(200);
    const pub = await request(app).get(`/v1/sites/site-a/content/news/${e.id}`).expect(200);
    expect(pub.body.data.title).toBe('v1');
  });

  it('requires required fields to publish but not to save a draft', async () => {
    const e = await createEntry({ body: '<p>no title yet</p>' });
    const res = await request(app).post(`/v1/admin/sites/site-a/entries/${e.id}/publish`).set(as(BOB)).send({}).expect(400);
    expect(res.body.error.message).toMatch(/Title is required/);
  });

  it('rejects stale writes (optimistic concurrency)', async () => {
    const e = await createEntry({ title: 'one' });
    await request(app).patch(`/v1/admin/sites/site-a/entries/${e.id}`).set(as(ALICE))
      .send({ data: { title: 'alice' }, expectedUpdatedAt: e.updatedAt }).expect(200);
    await request(app).patch(`/v1/admin/sites/site-a/entries/${e.id}`).set(as(BOB))
      .send({ data: { title: 'bob' }, expectedUpdatedAt: '2000-01-01T00:00:00.000Z' }).expect(409);
  });

  it('restores a previous version into the draft', async () => {
    const e = await createEntry({ title: 'first' });
    await request(app).post(`/v1/admin/sites/site-a/entries/${e.id}/publish`).set(as(BOB)).send({}).expect(200);
    await request(app).post(`/v1/admin/sites/site-a/entries/${e.id}/publish`).set(as(BOB)).send({ data: { title: 'second' } }).expect(200);
    const versions = await request(app).get(`/v1/admin/sites/site-a/entries/${e.id}/versions`).set(as(BOB));
    const oldest = versions.body.data.at(-1);
    const res = await request(app).post(`/v1/admin/sites/site-a/entries/${e.id}/versions/${oldest.id}/restore`).set(as(BOB)).expect(200);
    expect(res.body.data.draft.title).toBe('first');
    expect(res.body.data.published.title).toBe('second');
  });
});

describe('input safety', () => {
  it('sanitizes rich text', async () => {
    const e = await createEntry({ title: 't', body: '<p onclick="x()">Hi<script>alert(1)</script><img src=x onerror=alert(1)></p>' });
    const res = await request(app).get(`/v1/admin/sites/site-a/entries/${e.id}`).set(as(BOB));
    expect(res.body.data.draft.body).toBe('<p>Hi</p>');
  });

  it('rejects javascript: links', async () => {
    const res = await request(app).post('/v1/admin/sites/site-a/types/news/entries').set(as(BOB))
      .send({ data: { title: 't', link: { label: 'x', url: 'javascript:alert(1)' } } });
    expect(res.status).toBe(400);
  });

  it('drops unknown fields', async () => {
    const e = await createEntry({ title: 't', isAdmin: true });
    const res = await request(app).get(`/v1/admin/sites/site-a/entries/${e.id}`).set(as(BOB));
    expect(res.body.data.draft).toEqual({ title: 't' });
  });

  it('refuses SVG and oversize uploads', async () => {
    await request(app).post('/v1/admin/sites/site-a/media/uploads').set(as(BOB))
      .send({ name: 'x.svg', contentType: 'image/svg+xml', size: 100 }).expect(400);
    await request(app).post('/v1/admin/sites/site-a/media/uploads').set(as(BOB))
      .send({ name: 'x.jpg', contentType: 'image/jpeg', size: 50 * 1024 * 1024 }).expect(400);
  });

  it('removes uploads whose real type does not match', async () => {
    const up = await request(app).post('/v1/admin/sites/site-a/media/uploads').set(as(BOB))
      .send({ name: '../../evil name.jpg', contentType: 'image/jpeg', size: 100 }).expect(201);
    const media = await store.getMedia('site-a', up.body.data.mediaId);
    expect(media!.path).toMatch(/^tenants\/site-a\/media\/[a-z0-9]+\/evil-name\.jpg$/);
    blobs.files.set(media!.path, { size: 100, contentType: 'text/html' });
    await request(app).post(`/v1/admin/sites/site-a/media/${media!.id}/complete`).set(as(BOB)).send({}).expect(400);
    expect(blobs.files.has(media!.path)).toBe(false);
  });

  it('rejects invalid site IDs and origins', async () => {
    await request(app).post('/v1/admin/sites').set(as(ADMIN)).send({ id: 'Bad ID!', name: 'x' }).expect(400);
    await request(app).post('/v1/admin/sites').set(as(ADMIN))
      .send({ id: 'ok-site', name: 'x', allowedOrigins: ['https://x.com/path'] }).expect(400);
  });
});

describe('public API', () => {
  it('sends CORS headers only to allowed origins', async () => {
    const ok = await request(app).get('/v1/sites/site-a/types').set('Origin', 'https://site-a.test');
    expect(ok.headers['access-control-allow-origin']).toBe('https://site-a.test');
    const bad = await request(app).get('/v1/sites/site-a/types').set('Origin', 'https://evil.test');
    expect(bad.headers['access-control-allow-origin']).toBeUndefined();
  });

  it('is read-only', async () => {
    await request(app).post('/v1/sites/site-a/content/news').send({}).expect(405);
  });

  it('admin API refuses unknown browser origins', async () => {
    const res = await request(app).options('/v1/admin/sites').set('Origin', 'https://evil.test')
      .set('Access-Control-Request-Method', 'GET');
    expect(res.headers['access-control-allow-origin']).toBeUndefined();
  });

  it('returns 404 for unknown sites', async () => {
    await request(app).get('/v1/sites/nope/types').expect(404);
  });
});
