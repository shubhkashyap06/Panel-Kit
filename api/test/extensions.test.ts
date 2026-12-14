import request from 'supertest';
import { beforeEach, describe, expect, it } from 'vitest';
import { createApp } from '../src/app.js';
import type { Config, Deps } from '../src/deps.js';
import { CHUNK_SIZE } from '../src/lib/files.js';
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

const ALICE = 'tok-alice'; // owner
const BOB = 'tok-bob'; // editor
const as = (token: string) => ({ Authorization: `Bearer ${token}` });

let store: MemoryStore;
let blobs: MemoryBlobs;
let app: ReturnType<typeof createApp>;
let hookCalls: string[];
let hookStatus: number;

/** A schema shaped like a real school website: nested lists, groups and page blocks. */
const pageType = {
  id: 'pages',
  name: 'Pages',
  kind: 'collection',
  fields: [
    { key: 'title', label: 'Page title', type: 'text', required: true },
    { key: 'hero', label: 'Top banner', type: 'group', fields: [
      { key: 'eyebrow', label: 'Small label', type: 'text' },
      { key: 'color', label: 'Colour', type: 'color', options: ['blue', 'navy'] },
    ] },
    { key: 'video', label: 'Video', type: 'youtube' },
    { key: 'anchor', label: 'Anchor', type: 'id' },
    { key: 'link', label: 'Link', type: 'url' },
    { key: 'tags', label: 'Tags', type: 'strings' },
    { key: 'category', label: 'Category', type: 'select', options: ['News', 'Events'] },
    { key: 'years', label: 'Results by year', type: 'list', summary: 'year', fields: [
      { key: 'year', label: 'Year', type: 'text', required: true },
      { key: 'toppers', label: 'Toppers', type: 'list', fields: [
        { key: 'name', label: 'Name', type: 'text', required: true },
        { key: 'photo', label: 'Photo', type: 'image' },
      ] },
    ] },
    { key: 'blocks', label: 'Page sections', type: 'blocks', variants: [
      { key: 'text', label: 'Text', fields: [
        { key: 'heading', label: 'Heading', type: 'text' },
        { key: 'body', label: 'Text', type: 'textarea', required: true },
      ] },
      { key: 'file', label: 'Download', fields: [
        { key: 'file', label: 'File', type: 'file', required: true },
      ] },
    ] },
  ],
};

beforeEach(async () => {
  store = new MemoryStore();
  const identity = new MemoryIdentity();
  blobs = new MemoryBlobs('chunked', config.publicApiUrl);
  hookCalls = [];
  hookStatus = 204;
  const fakeFetch = (async (url: string | URL | Request) => {
    hookCalls.push(String(url));
    return new Response(null, { status: hookStatus });
  }) as typeof fetch;
  const deps: Deps = { store, identity, blobs, config, fetch: fakeFetch };
  app = createApp(deps);

  identity.addUser(ALICE, { uid: 'u-alice', email: 'alice@test.dev' });
  identity.addUser(BOB, { uid: 'u-bob', email: 'bob@test.dev' });
  const at = new Date().toISOString();
  await store.createSite(
    { id: 'school', name: 'School', allowedOrigins: ['https://school.test'], ownerUid: 'u-alice', plan: 'free', createdAt: at, updatedAt: at },
    { uid: 'u-alice', email: 'alice@test.dev', role: 'owner', addedAt: at },
  );
  await store.putMember('school', { uid: 'u-bob', email: 'bob@test.dev', role: 'editor', addedAt: at });
  await request(app).post('/v1/admin/sites/school/types').set(as(ALICE)).send(pageType).expect(201);
});

async function newPage(data: Record<string, unknown>) {
  return request(app).post('/v1/admin/sites/school/types/pages/entries').set(as(BOB)).send({ data });
}

describe('nested content', () => {
  it('stores groups, lists inside lists and page blocks exactly', async () => {
    const data = {
      title: '  About us ',
      hero: { eyebrow: 'Since 1986', color: 'navy' },
      tags: ['a', 'b'],
      category: '',
      years: [{ year: '2025', toppers: [{ name: 'Asha', photo: { url: '/uploads/asha.webp', alt: '' } }] }],
      blocks: [
        { type: 'text', heading: 'Hello', body: 'Paragraph one.\n\nParagraph two.\n' },
        { type: 'file', file: { url: '/uploads/prospectus.pdf', name: 'Prospectus' } },
      ],
    };
    const res = await newPage(data);
    expect(res.status).toBe(201);
    const draft = res.body.data.draft;
    expect(draft.title).toBe('  About us '); // text is stored exactly as typed
    expect(draft.blocks[0].body).toBe('Paragraph one.\n\nParagraph two.\n');
    expect(draft.years[0].toppers[0].name).toBe('Asha');
    expect(draft.blocks[1].file.url).toBe('/uploads/prospectus.pdf');
    expect(draft.category).toBe('');
  });

  it('normalises YouTube links and fills empty IDs', async () => {
    const res = await newPage({ title: 'x', video: 'https://www.youtube.com/watch?v=dQw4w9WgXcQ&t=10', anchor: '' });
    expect(res.body.data.draft.video).toBe('dQw4w9WgXcQ');
    expect(res.body.data.draft.anchor).toMatch(/^[a-z0-9]{10}$/);
    const short = await newPage({ title: 'x', video: 'https://youtu.be/dQw4w9WgXcQ' });
    expect(short.body.data.draft.video).toBe('dQw4w9WgXcQ');
    await newPage({ title: 'x', video: 'https://vimeo.com/123' }).then((r) => expect(r.status).toBe(400));
  });

  it('names deep fields in publish errors', async () => {
    const { body } = await newPage({ title: 'x', years: [{ year: '2025', toppers: [{ name: '' }] }] });
    const res = await request(app).post(`/v1/admin/sites/school/entries/${body.data.id}/publish`).set(as(BOB)).send({});
    expect(res.status).toBe(400);
    expect(res.body.error.message).toContain('Results by year › Toppers › Name is required');
  });

  it('checks block fields per block kind', async () => {
    const { body } = await newPage({ title: 'x', blocks: [{ type: 'text', heading: 'only a heading' }] });
    const res = await request(app).post(`/v1/admin/sites/school/entries/${body.data.id}/publish`).set(as(BOB)).send({});
    expect(res.status).toBe(400);
    expect(res.body.error.message).toContain('Page sections › Text › Text is required');
  });

  it('rejects unknown block kinds, unsafe links and bad colours', async () => {
    expect((await newPage({ title: 'x', blocks: [{ type: 'script', src: 'x' }] })).status).toBe(400);
    expect((await newPage({ title: 'x', link: 'javascript:alert(1)' })).status).toBe(400);
    expect((await newPage({ title: 'x', hero: { color: 'url(evil)' } })).status).toBe(400);
    expect((await newPage({ title: 'x', blocks: [{ type: 'file', file: { url: 'javascript:alert(1)' } }] })).status).toBe(400);
  });

  it('limits how deeply fields can nest', async () => {
    let field: Record<string, unknown> = { key: 'leaf', label: 'Leaf', type: 'text' };
    for (let i = 0; i < 6; i++) field = { key: `g${i}`, label: `Group ${i}`, type: 'group', fields: [field] };
    const res = await request(app).post('/v1/admin/sites/school/types').set(as(ALICE))
      .send({ id: 'deep', name: 'Deep', kind: 'single', fields: [field] });
    expect(res.status).toBe(400);
  });

  it('serves nested published content publicly', async () => {
    const { body } = await newPage({ title: 'About', years: [{ year: '2025', toppers: [{ name: 'Asha' }] }] });
    await request(app).post(`/v1/admin/sites/school/entries/${body.data.id}/publish`).set(as(BOB)).send({}).expect(200);
    const pub = await request(app).get('/v1/sites/school/content/pages').expect(200);
    expect(pub.body.data[0].years[0].toppers[0].name).toBe('Asha');
  });
});

describe('chunked uploads (Spark plan storage)', () => {
  const png = Buffer.concat([Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]), Buffer.alloc(CHUNK_SIZE + 5000, 7)]);

  async function start(size: number, contentType = 'image/png', name = 'photo.png') {
    const res = await request(app).post('/v1/admin/sites/school/media/uploads').set(as(BOB)).send({ name, contentType, size });
    expect(res.status).toBe(201);
    return res.body.data as { mediaId: string; mode: string; chunkSize: number; parts: number };
  }
  const put = (mediaId: string, part: number, bytes: Buffer) =>
    request(app).put(`/v1/admin/sites/school/media/${mediaId}/parts/${part}`).set(as(BOB))
      .set('Content-Type', 'application/octet-stream').send(bytes);

  it('uploads in parts, verifies the bytes and serves the file', async () => {
    const up = await start(png.length);
    expect(up.mode).toBe('chunked');
    expect(up.parts).toBe(2);
    await put(up.mediaId, 0, png.subarray(0, CHUNK_SIZE)).expect(204);
    await put(up.mediaId, 1, png.subarray(CHUNK_SIZE)).expect(204);
    const done = await request(app).post(`/v1/admin/sites/school/media/${up.mediaId}/complete`).set(as(BOB)).send({}).expect(200);
    expect(done.body.data.status).toBe('ready');
    expect(done.body.data.url).toBe(`https://api.example.test/v1/sites/school/files/${up.mediaId}/photo.png`);

    const file = await request(app).get(`/v1/sites/school/files/${up.mediaId}/photo.png`).buffer(true)
      .parse((res, cb) => { const c: Buffer[] = []; res.on('data', (d: Buffer) => c.push(d)); res.on('end', () => cb(null, Buffer.concat(c))); });
    expect(file.status).toBe(200);
    expect(file.headers['content-type']).toBe('image/png');
    expect(file.headers['cache-control']).toContain('immutable');
    expect(Buffer.compare(file.body as Buffer, png)).toBe(0);
  });

  it('rejects parts of the wrong size or number', async () => {
    const up = await start(png.length);
    await put(up.mediaId, 0, png.subarray(0, 1000)).expect(400);
    await put(up.mediaId, 5, png.subarray(0, CHUNK_SIZE)).expect(400);
  });

  it('removes a file whose bytes are not what it claims to be', async () => {
    const html = Buffer.from('<html><script>alert(1)</script></html>');
    const up = await start(html.length, 'image/png', 'evil.png');
    await put(up.mediaId, 0, html).expect(204);
    await request(app).post(`/v1/admin/sites/school/media/${up.mediaId}/complete`).set(as(BOB)).send({}).expect(400);
    await request(app).get(`/v1/sites/school/files/${up.mediaId}/evil.png`).expect(404);
    expect(blobs.files.size).toBe(0);
  });

  it('stops uploads at the free-tier storage cap and frees space on delete', async () => {
    const up = await start(png.length);
    await put(up.mediaId, 0, png.subarray(0, CHUNK_SIZE)).expect(204);
    await put(up.mediaId, 1, png.subarray(CHUNK_SIZE)).expect(204);
    await request(app).post(`/v1/admin/sites/school/media/${up.mediaId}/complete`).set(as(BOB)).send({}).expect(200);
    const usage = await request(app).get('/v1/admin/sites/school/storage').set(as(BOB)).expect(200);
    expect(usage.body.data).toEqual({ used: png.length, limit: 4 * 1024 * 1024 });

    const full = await request(app).post('/v1/admin/sites/school/media/uploads').set(as(BOB))
      .send({ name: 'big.png', contentType: 'image/png', size: 3.5 * 1024 * 1024 });
    expect(full.status).toBe(400);
    expect(full.body.error.message).toContain('Storage is full');

    await request(app).delete(`/v1/admin/sites/school/media/${up.mediaId}`).set(as(BOB)).expect(204);
    expect(store.storageUsed).toBe(0);
    await request(app).post('/v1/admin/sites/school/media/uploads').set(as(BOB))
      .send({ name: 'big.png', contentType: 'image/png', size: 3.5 * 1024 * 1024 }).expect(201);
  });

  it('does not serve files that are still uploading', async () => {
    const up = await start(png.length);
    await put(up.mediaId, 0, png.subarray(0, CHUNK_SIZE)).expect(204);
    await request(app).get(`/v1/sites/school/files/${up.mediaId}/photo.png`).expect(404);
  });
});

describe('rebuild hook', () => {
  const HOOK = 'https://api.vercel.com/v1/integrations/deploy/prj_x/secret123';

  it('keeps the hook URL secret, even from owners', async () => {
    await request(app).patch('/v1/admin/sites/school').set(as(ALICE)).send({ deployHook: HOOK }).expect(200);
    const owner = await request(app).get('/v1/admin/sites/school').set(as(ALICE)).expect(200);
    expect(JSON.stringify(owner.body)).not.toContain('secret123');
    expect(owner.body.data.rebuild).toMatchObject({ configured: true, host: 'api.vercel.com' });
    const editor = await request(app).get('/v1/admin/sites/school').set(as(BOB)).expect(200);
    expect(JSON.stringify(editor.body)).not.toContain('api.vercel.com');
    expect(editor.body.data.rebuild.configured).toBe(true);
  });

  it('refuses hooks pointing at private or non-https addresses', async () => {
    for (const bad of ['http://example.com/hook', 'https://127.0.0.1/hook', 'https://169.254.169.254/latest', 'https://localhost/x', 'https://[::1]/x', 'https://metadata.internal/x']) {
      await request(app).patch('/v1/admin/sites/school').set(as(ALICE)).send({ deployHook: bad }).expect(400);
    }
    await request(app).patch('/v1/admin/sites/school').set(as(BOB)).send({ deployHook: HOOK }).expect(403);
  });

  it('calls the hook after publishing, and publishing still works if the hook fails', async () => {
    await request(app).patch('/v1/admin/sites/school').set(as(ALICE)).send({ deployHook: HOOK }).expect(200);
    const { body } = await newPage({ title: 'News' });
    const pub = await request(app).post(`/v1/admin/sites/school/entries/${body.data.id}/publish`).set(as(BOB)).send({}).expect(200);
    expect(pub.body.rebuild).toBe('requested');
    expect(hookCalls).toEqual([HOOK]);

    hookStatus = 500;
    const again = await request(app).post(`/v1/admin/sites/school/entries/${body.data.id}/publish`).set(as(BOB)).send({ data: { title: 'News 2' } }).expect(200);
    expect(again.body.rebuild).toBe('failed');
    expect(again.body.data.published.title).toBe('News 2');
  });

  it('does not call anything when no hook is set, and saving drafts never rebuilds', async () => {
    const { body } = await newPage({ title: 'x' });
    await request(app).patch(`/v1/admin/sites/school/entries/${body.data.id}`).set(as(BOB)).send({ data: { title: 'y' } }).expect(200);
    await request(app).post(`/v1/admin/sites/school/entries/${body.data.id}/publish`).set(as(BOB)).send({}).expect(200);
    expect(hookCalls).toEqual([]);
    await request(app).post('/v1/admin/sites/school/rebuild').set(as(BOB)).send({}).expect(400);
  });
});
