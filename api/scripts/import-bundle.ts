/**
 * Loads a whole website into PanelKit from a "bundle": its content types and
 * every entry, published. Used to move an existing site (whose content lives in
 * JSON files) onto PanelKit in one step. Safe to re-run: types and entries with
 * the same IDs are overwritten, nothing else is touched.
 *
 *   npm run import-bundle -w api -- ./bundle.json [--owner you@example.com] [--dry-run]
 *
 * bundle.json:
 * {
 *   "site":    { "id": "my-school", "name": "My School", "allowedOrigins": ["https://www.myschool.in"] },
 *   "types":   [ { "id": "notices", "name": "Notice board", "kind": "collection", "fields": [...] } ],
 *   "entries": [ { "typeId": "notices", "id": "abc123", "data": { ... } } ]
 * }
 *
 * --owner is needed only the first time, when the site does not exist yet.
 * Entries are checked like a dashboard save. Missing required fields are listed
 * as warnings but do not stop the import (the content is live on the site today).
 * Credentials come from the environment, exactly like the API.
 */
import { randomUUID } from 'node:crypto';
import { readFileSync } from 'node:fs';
import { createFirebaseDeps } from '../src/lib/firebase.js';
import { contentTypeInputSchema, siteIdSchema, validateEntryData } from '../src/lib/schema.js';
import type { ContentType, Entry, Site } from '../src/types.js';

interface Bundle {
  site: { id: string; name: string; allowedOrigins?: string[] };
  types: unknown[];
  entries: Array<{ typeId: string; id: string; data: unknown }>;
}

const args = process.argv.slice(2);
const ownerIdx = args.indexOf('--owner');
const ownerEmail = ownerIdx >= 0 ? args[ownerIdx + 1]?.trim().toLowerCase() : undefined;
const file = args.find((a, i) => !a.startsWith('--') && (ownerIdx < 0 || i !== ownerIdx + 1));
const dryRun = args.includes('--dry-run');
if (!file) {
  console.error('Usage: npm run import-bundle -w api -- ./bundle.json [--owner you@example.com] [--dry-run]');
  process.exit(1);
}

const bundle = JSON.parse(readFileSync(file, 'utf8')) as Bundle;
const siteId = siteIdSchema.parse(bundle.site.id);
const at = new Date().toISOString();
const ENTRY_ID = /^[A-Za-z0-9_-]{1,64}$/;

/* 1. Check everything first, so a bad bundle changes nothing. */
const types = new Map<string, ContentType>();
let problems = 0;
for (const raw of bundle.types) {
  const r = contentTypeInputSchema.safeParse(raw);
  if (!r.success) {
    problems++;
    const id = (raw as { id?: string }).id ?? '?';
    for (const issue of r.error.issues.slice(0, 5)) console.error(`✗ type ${id}: ${issue.path.join('.')}: ${issue.message}`);
    continue;
  }
  types.set(r.data.id, { ...r.data, createdAt: at, updatedAt: at });
}

const entries: Entry[] = [];
const orders = new Map<string, number>();
const seen = new Set<string>();
const warnings: string[] = [];
for (const e of bundle.entries) {
  const type = types.get(e.typeId);
  const where = `${e.typeId}/${e.id}`;
  if (!type) { problems++; console.error(`✗ ${where}: unknown content type`); continue; }
  if (!ENTRY_ID.test(e.id)) { problems++; console.error(`✗ ${where}: invalid ID`); continue; }
  if (seen.has(e.id)) { problems++; console.error(`✗ ${where}: duplicate entry ID`); continue; }
  seen.add(e.id);
  if (type.kind === 'single' && e.id !== type.id) { problems++; console.error(`✗ ${where}: a single page's ID must be "${type.id}"`); continue; }
  let data;
  try {
    data = validateEntryData(type, e.data, 'draft');
  } catch (err) {
    problems++;
    const fields = (err as { details?: { fields?: Record<string, string> } }).details?.fields ?? {};
    console.error(`✗ ${where}: ${(err as Error).message}`);
    for (const [path, msg] of Object.entries(fields).slice(0, 8)) console.error(`    ${path}: ${msg}`);
    continue;
  }
  try {
    validateEntryData(type, data, 'publish');
  } catch (err) {
    warnings.push(`${where}: ${(err as Error).message.replace(/^Can't publish yet: /, '')}`);
  }
  const order = orders.get(type.id) ?? 0;
  orders.set(type.id, order + 1);
  entries.push({
    id: e.id, typeId: type.id, draft: data, published: data, isPublished: true, hasUnpublishedChanges: false,
    order, createdAt: at, updatedAt: at, publishedAt: at, updatedBy: 'import',
  });
}

if (warnings.length) {
  console.warn(`! ${warnings.length} entr${warnings.length === 1 ? 'y is' : 'ies are'} missing required fields (imported anyway; editors fill them in before the next publish):`);
  for (const w of warnings.slice(0, 30)) console.warn(`    ${w}`);
}
if (problems) {
  console.error(`\n✗ ${problems} problem(s). Nothing was imported.`);
  process.exit(1);
}
console.log(`✓ Bundle is valid: ${types.size} content types, ${entries.length} entries.`);
if (dryRun) process.exit(0);

const { store, identity } = createFirebaseDeps();

/* 2. Site (created on the first run). */
let site = await store.getSite(siteId);
if (!site) {
  if (!ownerEmail) {
    console.error(`Site "${siteId}" does not exist yet. Re-run with --owner <email> to create it.`);
    process.exit(1);
  }
  const owner = await identity.getOrCreateUserByEmail(ownerEmail);
  site = {
    id: siteId, name: bundle.site.name, allowedOrigins: bundle.site.allowedOrigins ?? [],
    ownerUid: owner.uid, plan: 'free', createdAt: at, updatedAt: at,
  } satisfies Site;
  await store.createSite(site, { uid: owner.uid, email: ownerEmail, role: 'owner', addedAt: at });
  console.log(`✓ Created site ${siteId} (owner ${ownerEmail})`);
  if (owner.created) console.log(`  ${ownerEmail} has no password yet: use "Forgot password" on the login page.`);
} else if (bundle.site.allowedOrigins?.length) {
  const merged = [...new Set([...site.allowedOrigins, ...bundle.site.allowedOrigins])];
  if (merged.length !== site.allowedOrigins.length) await store.updateSite(siteId, { allowedOrigins: merged, updatedAt: at });
}

/* 3. Types, then entries (each with a version, so history starts at the import). */
for (const t of types.values()) {
  const existing = await store.getType(siteId, t.id);
  await store.putType(siteId, existing ? { ...t, createdAt: existing.createdAt } : t);
}
let n = 0;
for (const e of entries) {
  await store.putEntry(siteId, e);
  await store.addVersion(siteId, { id: randomUUID().replace(/-/g, '').slice(0, 20), entryId: e.id, data: e.published!, publishedAt: at, publishedBy: 'import' });
  if (++n % 25 === 0) console.log(`  … ${n}/${entries.length}`);
}
await store.addAudit(siteId, {
  id: randomUUID().replace(/-/g, '').slice(0, 20), at, actorUid: 'import', actorEmail: 'import',
  action: 'site.import', target: siteId, meta: { types: types.size, entries: entries.length },
});
console.log(`✓ Imported ${types.size} content types and ${entries.length} entries into ${siteId}.`);
process.exit(0);
