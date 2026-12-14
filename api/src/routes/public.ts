import { Router, type NextFunction, type Request, type Response } from 'express';
import type { Deps, EntrySort } from '../deps.js';
import { badRequest, notFound } from '../lib/errors.js';
import type { ContentType, Entry, Site } from '../types.js';

const SITE_CACHE_MS = 30_000;
const SORTS: EntrySort[] = ['order', '-publishedAt'];

/** Shape served to websites: published fields plus a small `_meta` block. Drafts never leave the server. */
export function toPublicEntry(e: Entry) {
  return {
    id: e.id,
    ...(e.published ?? {}),
    _meta: { order: e.order, publishedAt: e.publishedAt },
  };
}

function publicType(t: ContentType) {
  return { id: t.id, name: t.name, kind: t.kind, fields: t.fields };
}

/**
 * Read-only public API used by the embed script, SDK and any website.
 * - Only published content is returned.
 * - Browser access is limited to the site's allowed origins (CORS).
 * - Responses are CDN-cacheable for a few seconds so edits go live quickly.
 */
export function publicRouter(deps: Deps): Router {
  const router = Router({ mergeParams: true });
  const siteCache = new Map<string, { site: Site | null; at: number }>();

  async function loadSite(siteId: string): Promise<Site | null> {
    const hit = siteCache.get(siteId);
    if (hit && Date.now() - hit.at < SITE_CACHE_MS) return hit.site;
    const site = await deps.store.getSite(siteId);
    siteCache.set(siteId, { site, at: Date.now() });
    if (siteCache.size > 5000) siteCache.clear();
    return site;
  }

  router.use('/:siteId', async (req: Request, res: Response, next: NextFunction) => {
    const site = await loadSite(String(req.params.siteId));
    res.vary('Origin');

    const origin = req.headers.origin;
    if (site && origin && (site.allowedOrigins.includes('*') || site.allowedOrigins.includes(origin))) {
      res.setHeader('Access-Control-Allow-Origin', origin);
      res.setHeader('Access-Control-Allow-Methods', 'GET, OPTIONS');
      res.setHeader('Access-Control-Allow-Headers', 'Content-Type');
      res.setHeader('Access-Control-Max-Age', '600');
    }
    if (req.method === 'OPTIONS') { res.status(204).end(); return; }
    if (req.method !== 'GET' && req.method !== 'HEAD') { res.status(405).json({ error: { code: 'method_not_allowed', message: 'Read-only API' } }); return; }
    if (!site) throw notFound('Site not found');

    req.site = site;
    const s = deps.config.publicCacheSeconds;
    res.setHeader('Cache-Control', `public, max-age=0, s-maxage=${s}, stale-while-revalidate=30`);
    next();
  });

  router.get('/:siteId/types', async (req, res) => {
    const types = await deps.store.listTypes(req.site!.id);
    res.json({ data: types.map(publicType) });
  });

  router.get('/:siteId/content/:typeId', async (req, res) => {
    const siteId = req.site!.id;
    const type = await deps.store.getType(siteId, String(req.params.typeId));
    if (!type) throw notFound('Content type not found');
    if (type.kind !== 'collection') throw badRequest(`"${type.id}" is a single page — use /single/${type.id}`);

    const limit = clampInt(req.query.limit, 1, 100, 50);
    const offset = clampInt(req.query.offset, 0, 10_000, 0);
    const sort = (SORTS as string[]).includes(String(req.query.sort)) ? (req.query.sort as EntrySort) : 'order';

    const rows = await deps.store.listEntries(siteId, type.id, { publishedOnly: true, limit: limit + 1, offset, sort });
    res.json({
      data: rows.slice(0, limit).map(toPublicEntry),
      limit,
      offset,
      hasMore: rows.length > limit,
    });
  });

  router.get('/:siteId/content/:typeId/:entryId', async (req, res) => {
    const e = await deps.store.getEntry(req.site!.id, String(req.params.entryId));
    if (!e || !e.isPublished || e.typeId !== req.params.typeId) throw notFound('Entry not found');
    res.json({ data: toPublicEntry(e) });
  });

  router.get('/:siteId/single/:typeId', async (req, res) => {
    const typeId = String(req.params.typeId);
    const e = await deps.store.getEntry(req.site!.id, typeId);
    if (!e || !e.isPublished || e.typeId !== typeId) throw notFound('Content not published yet');
    res.json({ data: toPublicEntry(e) });
  });

  /**
   * Files stored by the API itself (Firestore storage on the Spark plan). URLs are
   * immutable (a new upload gets a new ID), so they are cached for a year and a CDN
   * serves repeat views without touching the database.
   */
  router.get('/:siteId/files/:mediaId/:name', async (req, res) => {
    if (!deps.blobs.read) throw notFound('File not found');
    const m = await deps.store.getMedia(req.site!.id, String(req.params.mediaId));
    if (!m || m.status !== 'ready' || !m.path.endsWith(`/${String(req.params.name)}`)) throw notFound('File not found');
    const file = await deps.blobs.read(m.path);
    if (!file) throw notFound('File not found');
    res.setHeader('Content-Type', file.contentType);
    res.setHeader('Content-Length', String(file.data.length));
    res.setHeader('Cache-Control', 'public, max-age=31536000, s-maxage=31536000, immutable');
    res.setHeader('Content-Disposition', `inline; filename="${String(req.params.name).replace(/"/g, '')}"`);
    res.setHeader('X-Content-Type-Options', 'nosniff');
    res.end(req.method === 'HEAD' ? undefined : file.data);
  });

  return router;
}

function clampInt(v: unknown, min: number, max: number, fallback: number): number {
  const n = Number.parseInt(String(v ?? ''), 10);
  if (Number.isNaN(n)) return fallback;
  return Math.min(max, Math.max(min, n));
}
