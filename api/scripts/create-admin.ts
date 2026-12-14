/**
 * Makes an email a PanelKit platform admin (can create websites and see all of them).
 *
 *   npm run create-admin -w api -- you@example.com
 *
 * Uses the same env-var credentials as the API (api/.env) — never a key file.
 */
import { getAuth } from 'firebase-admin/auth';
import { getFirestore } from 'firebase-admin/firestore';
import { initFirebaseApp } from '../src/lib/firebase.js';

const email = process.argv[2]?.trim().toLowerCase();
if (!email || !email.includes('@')) {
  console.error('Usage: npm run create-admin -w api -- you@example.com');
  process.exit(1);
}

const app = initFirebaseApp();
const auth = getAuth(app);

let uid: string;
let created = false;
try {
  uid = (await auth.getUserByEmail(email)).uid;
} catch (err) {
  if ((err as { code?: string }).code !== 'auth/user-not-found') throw err;
  uid = (await auth.createUser({ email })).uid;
  created = true;
}

await getFirestore(app).collection('platformAdmins').doc(uid).set({ email, since: new Date().toISOString() });
console.log(`✓ ${email} is now a platform admin (uid ${uid}).`);

if (created) {
  const url = `${(process.env.DASHBOARD_URL ?? 'http://localhost:5173').replace(/\/$/, '')}/login`;
  const link = await auth.generatePasswordResetLink(email, { url });
  console.log('\nNew account created. Open this link to choose a password (expires in ~1 hour):\n');
  console.log(link);
}
process.exit(0);
