/**
 * Seeds the LOCAL Firebase emulators with a demo account and a sample school website.
 * Refuses to run against a real project.
 *
 *   npm run demo:seed     (from the repo root, with emulators running)
 *
 * Demo sign-in (emulator only):  demo@panelkit.test  /  demo-panelkit-2026
 */
import { getAuth } from 'firebase-admin/auth';
import { getFirestore } from 'firebase-admin/firestore';
import { FirestoreStore, initFirebaseApp } from '../src/lib/firebase.js';
import { validateEntryData } from '../src/lib/schema.js';
import { STARTERS } from '../src/lib/starters.js';
import type { Entry } from '../src/types.js';

if (!process.env.FIRESTORE_EMULATOR_HOST || !process.env.FIREBASE_AUTH_EMULATOR_HOST) {
  console.error('Refusing to seed: FIRESTORE_EMULATOR_HOST and FIREBASE_AUTH_EMULATOR_HOST must be set (emulators only).');
  process.exit(1);
}

const DEMO_EMAIL = 'demo@panelkit.test';
const DEMO_PASSWORD = 'demo-panelkit-2026';
const SITE = 'greenfield-school';

const app = initFirebaseApp();
const auth = getAuth(app);
const store = new FirestoreStore(getFirestore(app));

let uid: string;
try {
  uid = (await auth.getUserByEmail(DEMO_EMAIL)).uid;
} catch {
  uid = (await auth.createUser({ email: DEMO_EMAIL, password: DEMO_PASSWORD, emailVerified: true })).uid;
}
await getFirestore(app).collection('platformAdmins').doc(uid).set({ email: DEMO_EMAIL, since: new Date().toISOString() });

if (!(await store.getSite(SITE))) {
  const at = new Date().toISOString();
  await store.createSite(
    { id: SITE, name: 'Greenfield School', allowedOrigins: ['http://localhost:5174', 'http://127.0.0.1:5500'], ownerUid: uid, plan: 'free', createdAt: at, updatedAt: at },
    { uid, email: DEMO_EMAIL, role: 'owner', addedAt: at },
  );
  for (const t of STARTERS.school!.types) await store.putType(SITE, { ...structuredClone(t), createdAt: at, updatedAt: at });

  const day = (d: number) => new Date(Date.now() + d * 86_400_000).toISOString().slice(0, 10);
  const content: Record<string, Array<Record<string, unknown>>> = {
    hero: [{ headline: 'Curious minds, kind hearts', subheadline: 'A day school for ages 4–16, set in twelve acres of woodland.', cta: { label: 'Book a visit', url: '/admissions' } }],
    notices: [
      { text: 'Admissions for 2027 are now open', date: day(-2) },
      { text: 'Sports Day moves to Friday 20th', date: day(-1) },
      { text: 'Winter term reports are available on the parent portal', date: day(0) },
    ],
    news: [
      { title: 'Year 9 win the regional science fair', date: day(-3), summary: 'Their water-filtration project impressed the judges with its low cost and clever design.', body: '<p>Congratulations to the whole team!</p>' },
      { title: 'New library opens its doors', date: day(-10), summary: 'Twelve thousand books, quiet study pods and a maker space.', body: '<p>Thank you to every family who supported the appeal.</p>' },
      { title: 'Choir performs at the city cathedral', date: day(-18), summary: 'Forty pupils sang to a full house on Saturday evening.' },
    ],
    events: [
      { title: 'Open morning', date: day(9), location: 'Main hall', description: 'Tours led by pupils, with time to meet teachers.' },
      { title: 'Winter concert', date: day(16), location: 'Chapel' },
    ],
    faculty: [
      { name: 'Dr. Asha Menon', designation: 'Head of School', department: 'Leadership' },
      { name: 'Mr. Daniel Okafor', designation: 'Head of Science', department: 'Science' },
    ],
    contact: [{ phone: '+44 20 7946 0000', email: 'office@greenfield.test', address: '1 Woodland Lane\nGreenfield', hours: [{ day: 'Mon–Fri', time: '8:00–17:00' }] }],
  };

  for (const [typeId, rows] of Object.entries(content)) {
    const type = (await store.getType(SITE, typeId))!;
    for (const [i, row] of rows.entries()) {
      const data = validateEntryData(type, row, 'publish');
      const id = type.kind === 'single' ? type.id : `${typeId}-${i + 1}`;
      const ts = new Date(Date.now() - (rows.length - i) * 3_600_000).toISOString();
      const entry: Entry = {
        id, typeId, draft: data, published: data, isPublished: true, hasUnpublishedChanges: false,
        order: i, createdAt: ts, updatedAt: ts, publishedAt: ts, updatedBy: DEMO_EMAIL,
      };
      await store.putEntry(SITE, entry);
      await store.addVersion(SITE, { id: `${id}-v1`, entryId: id, data, publishedAt: ts, publishedBy: DEMO_EMAIL });
      await store.addAudit(SITE, { id: `seed-${typeId}-${i}`, at: ts, actorUid: uid, actorEmail: DEMO_EMAIL, action: 'entry.publish', target: `${typeId}/${id}` });
    }
  }
}

console.log(`✓ Demo ready. Sign in at http://localhost:5173 with ${DEMO_EMAIL} / ${DEMO_PASSWORD}`);
process.exit(0);
