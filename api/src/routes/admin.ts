import { randomUUID } from 'node:crypto';
import { Router, type Request } from 'express';
import { z } from 'zod';
import type { Deps } from '../deps.js';
import { badRequest, conflict, forbidden, notFound } from '../lib/errors.js';
import { safeFileName } from '../lib/sanitize.js';
import {
  contentTypeInputSchema, originSchema, parseBody, siteIdSchema, typeIdSchema, validateEntryData,
} from '../lib/schema.js';
import { STARTERS } from '../lib/starters.js';
import { requireSiteRole } from '../middleware/auth.js';
import type { ContentType, Entry, Media, Member, Site } from '../types.js';

const newId = () => randomUUID().replace(/-/g, '').slice(0, 20);

export const ALLOWED_UPLOAD_TYPES = new Set([
  'image/jpeg', 'image/png', 'image/webp', 'image/gif', 'image/avif', 'application/pdf',
]);

const roleSchema = z.enum(['owner', 'editor']);
const entryWriteSchema = z.object({
  data: z.record(z.unknown()).default({}),
  /** Optimistic concurrency: reject the write if someone else saved in between. */
  expectedUpdatedAt: z.string().optional(),
});

export function adminRouter(deps: Deps): Router {
  const r = Router();
  const { store } = deps;
  const now = () => (deps.now?.() ?? new Date()).toISOString();
  const owner = requireSiteRole(deps, 'owner');
  const editor = requireSiteRole(deps, 'editor');

  async function audit(req: Request, action: string, target: string, meta?: Record<string, unknown>) {
    try {
      await store.addAudit(req.site!.id, {
        id: newId(), at: now(), actorUid: req.user!.uid, actorEmail: req.user!.email, action, target, ...(meta ? { meta } : {}),
      });
    } catch (err) {
      console.error('audit write failed', err);
    }
  }

  async function loadType(siteId: string, typeId: string): Promise<ContentType> {
    const t = await store.getType(siteId, typeId);
    if (!t) throw notFound('Content type not found');
    return t;
  }

  async function loadEntry(siteId: string, entryId: string): Promise<Entry> {
    const e = await store.getEntry(siteId, entryId);
    if (!e) throw notFound('Entry not found');
    return e;
  }

  function checkFresh(entry: Entry, expected?: string) {
    if (expected && expected !== entry.updatedAt) {
      throw conflict(`${entry.updatedBy} saved a newer version of this entry. Reload to see their changes.`);
    }
  }

  /* ---------------------------- Account ---------------------------- */

  r.get('/me', (req, res) => {
    res.json({
      data: {
        uid: req.user!.uid,
        email: req.user!.email,
        isPlatformAdmin: !!req.isPlatformAdmin,
        canCreateSites: !!req.isPlatformAdmin || deps.config.allowSelfServeSites,
      },
    });
  });

  r.get('/starters', (_req, res) => {
    res.json({
      data: Object.entries(STARTERS).map(([id, s]) => ({ id, label: s.label, types: s.types.map((t) => t.name) })),
    });
  });

  /* ----------------------------- Sites ----------------------------- */

  r.get('/sites', async (req, res) => {
    const list = req.isPlatformAdmin
      ? (await store.listSites()).map((s) => ({ ...s, role: 'owner' as const }))
      : (await store.listSitesForUser(req.user!.uid)).map(({ site, role }) => ({ ...site, role }));
    list.sort((a, b) => a.name.localeCompare(b.name));
    res.json({ data: list });
  });

  r.post('/sites', async (req, res) => {
    if (!req.isPlatformAdmin && !deps.config.allowSelfServeSites) {
      throw forbidden('Only a PanelKit administrator can add new websites');
    }
    const body = parseBody(z.object({
      id: siteIdSchema,
      name: z.string().trim().min(1).max(80),
      allowedOrigins: z.array(originSchema).max(20).default([]),
      starter: z.enum(['blank', 'business', 'school']).default('blank'),
    }), req.body);

    const at = now();
    const site: Site = {
      id: body.id, name: body.name, allowedOrigins: [...new Set(body.allowedOrigins)],
      ownerUid: req.user!.uid, plan: 'free', createdAt: at, updatedAt: at,
    };
    const ownerMember: Member = { uid: req.user!.uid, email: req.user!.email, role: 'owner', addedAt: at };
    await store.createSite(site, ownerMember);
    for (const t of STARTERS[body.starter]?.types ?? []) {
      await store.putType(site.id, { ...structuredClone(t), createdAt: at, updatedAt: at });
    }
    req.site = site;
    await audit(req, 'site.create', site.id, { starter: body.starter });
    res.status(201).json({ data: { ...site, role: 'owner' } });
  });

  r.get('/sites/:siteId', editor, (req, res) => {
    res.json({ data: { ...req.site!, role: req.role } });
  });

  r.patch('/sites/:siteId', owner, async (req, res) => {
    const body = parseBody(z.object({
      name: z.string().trim().min(1).max(80).optional(),
      allowedOrigins: z.array(originSchema).max(20).optional(),
    }), req.body);
    const patch: Partial<Site> = { updatedAt: now() };
    if (body.name) patch.name = body.name;
    if (body.allowedOrigins) patch.allowedOrigins = [...new Set(body.allowedOrigins)];
    await store.updateSite(req.site!.id, patch);
    await audit(req, 'site.update', req.site!.id, { fields: Object.keys(body) });
    res.json({ data: { ...req.site!, ...patch, role: req.role } });
  });

  r.delete('/sites/:siteId', owner, async (req, res) => {
    const { confirm } = parseBody(z.object({ confirm: z.string() }), req.body);
    if (confirm !== req.site!.id) throw badRequest('Type the site ID to confirm deletion');
    await deps.blobs.deletePrefix(`tenants/${req.site!.id}/`);
    await store.deleteSite(req.site!.id);
    res.status(204).end();
  });

  /* ---------------------------- Members ---------------------------- */

  r.get('/sites/:siteId/members', editor, async (req, res) => {
    const members = await store.listMembers(req.site!.id);
    members.sort((a, b) => a.email.localeCompare(b.email));
    res.json({ data: members });
  });

  r.post('/sites/:siteId/members', owner, async (req, res) => {
    const body = parseBody(z.object({
      email: z.string().trim().toLowerCase().email('Enter a valid email'),
      role: roleSchema.default('editor'),
    }), req.body);
    const user = await deps.identity.getOrCreateUserByEmail(body.email);
    if (await store.getMember(req.site!.id, user.uid)) throw conflict(`${body.email} is already on this site`);
    const member: Member = { uid: user.uid, email: body.email, role: body.role, addedAt: now() };
    await store.putMember(req.site!.id, member);
    const setupLink = user.created ? await deps.identity.createSetupLink(body.email) : undefined;
    await audit(req, 'member.add', body.email, { role: body.role });
    res.status(201).json({ data: member, setupLink });
  });

  async function assertNotLastOwner(siteId: string, uid: string) {
    const members = await store.listMembers(siteId);
    const owners = members.filter((m) => m.role === 'owner');
    if (owners.length === 1 && owners[0]!.uid === uid) {
      throw badRequest('A site needs at least one owner. Make someone else an owner first.');
    }
  }

  r.patch('/sites/:siteId/members/:uid', owner, async (req, res) => {
    const { role } = parseBody(z.object({ role: roleSchema }), req.body);
    const m = await store.getMember(req.site!.id, req.params.uid!);
    if (!m) throw notFound('Member not found');
    if (m.role === 'owner' && role !== 'owner') await assertNotLastOwner(req.site!.id, m.uid);
    await store.putMember(req.site!.id, { ...m, role });
    await audit(req, 'member.role', m.email, { role });
    res.json({ data: { ...m, role } });
  });

  r.delete('/sites/:siteId/members/:uid', editor, async (req, res) => {
    const uid = req.params.uid!;
    if (req.role !== 'owner' && uid !== req.user!.uid) throw forbidden('Only owners can remove other people');
    const m = await store.getMember(req.site!.id, uid);
    if (!m) throw notFound('Member not found');
    if (m.role === 'owner') await assertNotLastOwner(req.site!.id, uid);
    await store.removeMember(req.site!.id, uid);
    await audit(req, 'member.remove', m.email);
    res.status(204).end();
  });

  /* -------------------------- Content types ------------------------- */

  r.get('/sites/:siteId/types', editor, async (req, res) => {
    const types = await store.listTypes(req.site!.id);
    const withCounts = await Promise.all(
      types.map(async (t) => ({ ...t, entryCount: await store.countEntries(req.site!.id, t.id) })),
    );
    res.json({ data: withCounts });
  });

  r.get('/sites/:siteId/types/:typeId', editor, async (req, res) => {
    res.json({ data: await loadType(req.site!.id, req.params.typeId!) });
  });

  r.post('/sites/:siteId/types', owner, async (req, res) => {
    const body = parseBody(contentTypeInputSchema, req.body);
    if (await store.getType(req.site!.id, body.id)) throw conflict(`A content type with ID "${body.id}" already exists`);
    const at = now();
    const type: ContentType = { ...body, createdAt: at, updatedAt: at };
    await store.putType(req.site!.id, type);
    await audit(req, 'type.create', type.id);
    res.status(201).json({ data: type });
  });

  r.put('/sites/:siteId/types/:typeId', owner, async (req, res) => {
    const existing = await loadType(req.site!.id, req.params.typeId!);
    const body = parseBody(contentTypeInputSchema.omit({ id: true }), req.body);
    if (existing.kind === 'collection' && body.kind === 'single'
      && (await store.countEntries(req.site!.id, existing.id)) > 1) {
      throw badRequest('This collection has several entries, so it cannot become a single page');
    }
    const type: ContentType = { ...existing, ...body, id: existing.id, updatedAt: now() };
    await store.putType(req.site!.id, type);
    await audit(req, 'type.update', type.id);
    res.json({ data: type });
  });

  r.delete('/sites/:siteId/types/:typeId', owner, async (req, res) => {
    const t = await loadType(req.site!.id, req.params.typeId!);
    await store.deleteEntriesOfType(req.site!.id, t.id);
    await store.deleteType(req.site!.id, t.id);
    await audit(req, 'type.delete', t.id);
    res.status(204).end();
  });

  /* ----------------------------- Entries ---------------------------- */

  r.get('/sites/:siteId/types/:typeId/entries', editor, async (req, res) => {
    const t = await loadType(req.site!.id, req.params.typeId!);
    const limit = Math.min(200, Math.max(1, Number(req.query.limit ?? 100) || 100));
    const offset = Math.max(0, Number(req.query.offset ?? 0) || 0);
    const [data, total] = await Promise.all([
      store.listEntries(req.site!.id, t.id, { limit, offset, sort: 'order' }),
      store.countEntries(req.site!.id, t.id),
    ]);
    res.json({ data, total });
  });

  r.post('/sites/:siteId/types/:typeId/entries', editor, async (req, res) => {
    const t = await loadType(req.site!.id, req.params.typeId!);
    const { data } = parseBody(entryWriteSchema, req.body);
    const clean = validateEntryData(t, data, 'draft');

    const id = t.kind === 'single' ? t.id : newId();
    if (t.kind === 'single' && (await store.getEntry(req.site!.id, id))) throw conflict('This page already exists');

    const at = now();
    const entry: Entry = {
      id, typeId: t.id, draft: clean, published: null, isPublished: false, hasUnpublishedChanges: true,
      order: await store.countEntries(req.site!.id, t.id),
      createdAt: at, updatedAt: at, publishedAt: null, updatedBy: req.user!.email,
    };
    await store.putEntry(req.site!.id, entry);
    await audit(req, 'entry.create', `${t.id}/${id}`);
    res.status(201).json({ data: entry });
  });

  r.get('/sites/:siteId/entries/:entryId', editor, async (req, res) => {
    res.json({ data: await loadEntry(req.site!.id, req.params.entryId!) });
  });

  r.patch('/sites/:siteId/entries/:entryId', editor, async (req, res) => {
    const entry = await loadEntry(req.site!.id, req.params.entryId!);
    const { data, expectedUpdatedAt } = parseBody(entryWriteSchema, req.body);
    checkFresh(entry, expectedUpdatedAt);
    const t = await loadType(req.site!.id, entry.typeId);
    const next: Entry = {
      ...entry, draft: validateEntryData(t, data, 'draft'), hasUnpublishedChanges: true,
      updatedAt: now(), updatedBy: req.user!.email,
    };
    await store.putEntry(req.site!.id, next);
    await audit(req, 'entry.save', `${t.id}/${entry.id}`);
    res.json({ data: next });
  });

  r.post('/sites/:siteId/entries/:entryId/publish', editor, async (req, res) => {
    const entry = await loadEntry(req.site!.id, req.params.entryId!);
    const body = parseBody(entryWriteSchema.partial(), req.body ?? {});
    checkFresh(entry, body.expectedUpdatedAt);
    const t = await loadType(req.site!.id, entry.typeId);
    const clean = validateEntryData(t, body.data ?? entry.draft, 'publish');

    const at = now();
    const next: Entry = {
      ...entry, draft: clean, published: clean, isPublished: true, hasUnpublishedChanges: false,
      publishedAt: at, updatedAt: at, updatedBy: req.user!.email,
    };
    await store.putEntry(req.site!.id, next);
    await store.addVersion(req.site!.id, { id: newId(), entryId: entry.id, data: clean, publishedAt: at, publishedBy: req.user!.email });
    await audit(req, 'entry.publish', `${t.id}/${entry.id}`);
    res.json({ data: next });
  });

  r.post('/sites/:siteId/entries/:entryId/unpublish', editor, async (req, res) => {
    const entry = await loadEntry(req.site!.id, req.params.entryId!);
    const next: Entry = {
      ...entry, published: null, isPublished: false, hasUnpublishedChanges: true,
      publishedAt: null, updatedAt: now(), updatedBy: req.user!.email,
    };
    await store.putEntry(req.site!.id, next);
    await audit(req, 'entry.unpublish', `${entry.typeId}/${entry.id}`);
    res.json({ data: next });
  });

  r.delete('/sites/:siteId/entries/:entryId', editor, async (req, res) => {
    const entry = await loadEntry(req.site!.id, req.params.entryId!);
    await store.deleteEntry(req.site!.id, entry.id);
    await audit(req, 'entry.delete', `${entry.typeId}/${entry.id}`);
    res.status(204).end();
  });

  r.post('/sites/:siteId/types/:typeId/reorder', editor, async (req, res) => {
    const t = await loadType(req.site!.id, req.params.typeId!);
    const { ids } = parseBody(z.object({ ids: z.array(z.string().max(64)).min(1).max(2000) }), req.body);
    if (new Set(ids).size !== ids.length) throw badRequest('Duplicate IDs in order');
    const entries = await store.listEntries(req.site!.id, t.id, { limit: 5000, offset: 0, sort: 'order' });
    const known = new Set(entries.map((e) => e.id));
    if (ids.some((id) => !known.has(id))) throw badRequest('Order contains entries from another content type');
    await store.setEntryOrders(req.site!.id, ids.map((id, order) => ({ id, order })));
    await audit(req, 'entry.reorder', t.id);
    res.status(204).end();
  });

  r.get('/sites/:siteId/entries/:entryId/versions', editor, async (req, res) => {
    await loadEntry(req.site!.id, req.params.entryId!);
    res.json({ data: await store.listVersions(req.site!.id, req.params.entryId!, 50) });
  });

  r.post('/sites/:siteId/entries/:entryId/versions/:versionId/restore', editor, async (req, res) => {
    const entry = await loadEntry(req.site!.id, req.params.entryId!);
    const v = await store.getVersion(req.site!.id, entry.id, req.params.versionId!);
    if (!v) throw notFound('Version not found');
    const t = await loadType(req.site!.id, entry.typeId);
    const next: Entry = {
      ...entry, draft: validateEntryData(t, v.data, 'draft'), hasUnpublishedChanges: true,
      updatedAt: now(), updatedBy: req.user!.email,
    };
    await store.putEntry(req.site!.id, next);
    await audit(req, 'entry.restore', `${t.id}/${entry.id}`, { versionId: v.id });
    res.json({ data: next });
  });

  /* ------------------------------ Media ----------------------------- */

  r.get('/sites/:siteId/media', editor, async (req, res) => {
    res.json({ data: await store.listMedia(req.site!.id, 500) });
  });

  r.post('/sites/:siteId/media/uploads', editor, async (req, res) => {
    const body = parseBody(z.object({
      name: z.string().trim().min(1).max(200),
      contentType: z.string().trim().toLowerCase(),
      size: z.number().int().positive(),
    }), req.body);
    if (!ALLOWED_UPLOAD_TYPES.has(body.contentType)) {
      throw badRequest('Upload JPG, PNG, WebP, GIF, AVIF or PDF files');
    }
    const max = deps.config.maxUploadBytes;
    if (body.size > max) throw badRequest(`Files must be ${Math.round(max / 1024 / 1024)} MB or smaller`);

    const id = newId();
    const path = `tenants/${req.site!.id}/media/${id}/${safeFileName(body.name)}`;
    const media: Media = {
      id, path, url: deps.blobs.publicUrl(path), name: body.name, contentType: body.contentType,
      size: body.size, alt: '', status: 'pending', createdAt: now(), createdBy: req.user!.email,
    };
    await store.putMedia(req.site!.id, media);
    const uploadUrl = await deps.blobs.createUploadUrl(path, body.contentType, max);
    res.status(201).json({
      data: {
        mediaId: id,
        uploadUrl,
        method: 'PUT',
        headers: { 'Content-Type': body.contentType, 'x-goog-content-length-range': `0,${max}` },
      },
    });
  });

  r.post('/sites/:siteId/media/:mediaId/complete', editor, async (req, res) => {
    const m = await store.getMedia(req.site!.id, req.params.mediaId!);
    if (!m) throw notFound('Upload not found');
    const { alt } = parseBody(z.object({ alt: z.string().trim().max(300).default('') }), req.body ?? {});
    const stat = await deps.blobs.stat(m.path);
    if (!stat) throw badRequest('The file was not uploaded. Please try again.');
    if (stat.size > deps.config.maxUploadBytes || stat.contentType !== m.contentType) {
      await deps.blobs.delete(m.path);
      await store.deleteMedia(req.site!.id, m.id);
      throw badRequest('The uploaded file did not match what was expected and was removed');
    }
    const ready: Media = { ...m, size: stat.size, alt, status: 'ready' };
    await store.putMedia(req.site!.id, ready);
    await audit(req, 'media.upload', m.name);
    res.json({ data: ready });
  });

  r.patch('/sites/:siteId/media/:mediaId', editor, async (req, res) => {
    const m = await store.getMedia(req.site!.id, req.params.mediaId!);
    if (!m) throw notFound('File not found');
    const { alt } = parseBody(z.object({ alt: z.string().trim().max(300) }), req.body);
    const next = { ...m, alt };
    await store.putMedia(req.site!.id, next);
    res.json({ data: next });
  });

  r.delete('/sites/:siteId/media/:mediaId', editor, async (req, res) => {
    const m = await store.getMedia(req.site!.id, req.params.mediaId!);
    if (!m) throw notFound('File not found');
    await deps.blobs.delete(m.path);
    await store.deleteMedia(req.site!.id, m.id);
    await audit(req, 'media.delete', m.name);
    res.status(204).end();
  });

  /* ---------------------------- Activity ---------------------------- */

  r.get('/sites/:siteId/activity', editor, async (req, res) => {
    const limit = Math.min(200, Math.max(1, Number(req.query.limit ?? 100) || 100));
    res.json({ data: await store.listAudit(req.site!.id, limit) });
  });

  // Reject malformed type IDs early on routes that take one.
  r.param('typeId', (_req, _res, next, value: string) => {
    if (!typeIdSchema.safeParse(value).success) throw notFound('Content type not found');
    next();
  });

  return r;
}
