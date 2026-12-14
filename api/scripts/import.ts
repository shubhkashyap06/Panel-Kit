/**
 * Imports existing content into a site and publishes it. Useful when moving a
 * website (e.g. one with hard-coded content) onto PanelKit.
 *
 *   npm run import -w api -- ./content.json [--draft]
 *
 * content.json:
 * {
 *   "siteId": "my-school",
 *   "entries": {
 *     "news":  [{ "title": "Sports day", "date": "2026-01-10", "summary": "..." }],
 *     "hero":  [{ "headline": "Welcome" }]
 *   }
 * }
 *
 * Content types must already exist (create the site with a starter, or in the dashboard).
 * Every entry is validated exactly like a dashboard edit.
 */
import { randomUUID } from 'node:crypto';
import { readFileSync } from 'node:fs';
import { getFirestore } from 'firebase-admin/firestore';
import { initFirebaseApp, FirestoreStore } from '../src/lib/firebase.js';
import { validateEntryData } from '../src/lib/schema.js';
import type { Entry } from '../src/types.js';

const file = process.argv[2];
const asDraft = process.argv.includes('--draft');
if (!file) {
  console.error('Usage: npm run import -w api -- ./content.json [--draft]');
  process.exit(1);
}

const input = JSON.parse(readFileSync(file, 'utf8')) as { siteId: string; entries: Record<string, unknown[]> };
const store = new FirestoreStore(getFirestore(initFirebaseApp()));

if (!(await store.getSite(input.siteId))) {
  console.error(`Site "${input.siteId}" not found. Create it in the dashboard first.`);
  process.exit(1);
}

let ok = 0;
let failed = 0;
for (const [typeId, rows] of Object.entries(input.entries)) {
  const type = await store.getType(input.siteId, typeId);
  if (!type) { console.warn(`! Skipping "${typeId}": no such content type`); continue; }
  let order = await store.countEntries(input.siteId, typeId);

  for (const [i, row] of rows.entries()) {
    try {
      const data = validateEntryData(type, row, asDraft ? 'draft' : 'publish');
      const at = new Date().toISOString();
      const id = type.kind === 'single' ? type.id : randomUUID().replace(/-/g, '').slice(0, 20);
      const entry: Entry = {
        id, typeId, draft: data, published: asDraft ? null : data, isPublished: !asDraft,
        hasUnpublishedChanges: asDraft, order: order++, createdAt: at, updatedAt: at,
        publishedAt: asDraft ? null : at, updatedBy: 'import',
      };
      await store.putEntry(input.siteId, entry);
      if (!asDraft) await store.addVersion(input.siteId, { id: randomUUID().slice(0, 20), entryId: id, data, publishedAt: at, publishedBy: 'import' });
      ok++;
    } catch (err) {
      failed++;
      console.warn(`! ${typeId}[${i}]: ${(err as Error).message}`);
    }
  }
}
console.log(`✓ Imported ${ok} entr${ok === 1 ? 'y' : 'ies'}${failed ? `, ${failed} failed` : ''}.`);
process.exit(failed ? 1 : 0);
