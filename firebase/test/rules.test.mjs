// Security-rules tests. Run with: npm run test:rules (from the repo root).
// Requires Java + firebase-tools; runs entirely against local emulators.
import { readFileSync } from 'node:fs';
import { after, before, beforeEach, describe, it } from 'node:test';
import {
  assertFails, assertSucceeds, initializeTestEnvironment,
} from '@firebase/rules-unit-testing';
import { doc, getDoc, setDoc, deleteDoc, collectionGroup, query, where, getDocs } from 'firebase/firestore';

let env;

before(async () => {
  env = await initializeTestEnvironment({
    projectId: 'demo-panelkit',
    firestore: { rules: readFileSync(new URL('../firestore.rules', import.meta.url), 'utf8'), host: '127.0.0.1', port: 8080 },
    storage: { rules: readFileSync(new URL('../storage.rules', import.meta.url), 'utf8'), host: '127.0.0.1', port: 9199 },
  });
});

after(async () => { await env?.cleanup(); });

beforeEach(async () => {
  await env.clearFirestore();
  await env.withSecurityRulesDisabled(async (ctx) => {
    const db = ctx.firestore();
    await setDoc(doc(db, 'tenants/site-a'), { id: 'site-a', name: 'A' });
    await setDoc(doc(db, 'tenants/site-a/members/alice'), { uid: 'alice', role: 'owner', siteId: 'site-a' });
    await setDoc(doc(db, 'tenants/site-a/entries/e1'), { typeId: 'news', draft: { title: 'secret draft' } });
    await setDoc(doc(db, 'tenants/site-b'), { id: 'site-b', name: 'B' });
    await setDoc(doc(db, 'tenants/site-b/members/mallory'), { uid: 'mallory', role: 'owner', siteId: 'site-b' });
    await setDoc(doc(db, 'platformAdmins/root'), { since: 'now' });
    await ctx.storage().ref('tenants/site-a/media/m1/photo.jpg').putString('img');
    await ctx.storage().ref('private/secret.txt').putString('secret');
  });
});

const db = (uid) => (uid ? env.authenticatedContext(uid) : env.unauthenticatedContext()).firestore();
const storage = (uid) => (uid ? env.authenticatedContext(uid) : env.unauthenticatedContext()).storage();

describe('firestore', () => {
  it('members can read their own tenant', async () => {
    await assertSucceeds(getDoc(doc(db('alice'), 'tenants/site-a')));
    await assertSucceeds(getDoc(doc(db('alice'), 'tenants/site-a/entries/e1')));
  });

  it('other tenants cannot read it', async () => {
    await assertFails(getDoc(doc(db('mallory'), 'tenants/site-a')));
    await assertFails(getDoc(doc(db('mallory'), 'tenants/site-a/entries/e1')));
  });

  it('anonymous users cannot read anything', async () => {
    await assertFails(getDoc(doc(db(null), 'tenants/site-a')));
    await assertFails(getDoc(doc(db(null), 'tenants/site-a/entries/e1')));
  });

  it('nobody can write from a browser — not even owners', async () => {
    await assertFails(setDoc(doc(db('alice'), 'tenants/site-a/entries/e2'), { typeId: 'news' }));
    await assertFails(deleteDoc(doc(db('alice'), 'tenants/site-a/entries/e1')));
    await assertFails(setDoc(doc(db('mallory'), 'tenants/site-a/members/mallory'), { role: 'owner' }));
    await assertFails(setDoc(doc(db('alice'), 'platformAdmins/alice'), {}));
  });

  it('platform admins can read every tenant', async () => {
    await assertSucceeds(getDoc(doc(db('root'), 'tenants/site-b')));
  });

  it('users can only query their own memberships', async () => {
    await assertSucceeds(getDocs(query(collectionGroup(db('alice'), 'members'), where('uid', '==', 'alice'))));
    await assertFails(getDocs(query(collectionGroup(db('alice'), 'members'), where('uid', '==', 'mallory'))));
  });
});

describe('storage', () => {
  it('media is publicly readable', async () => {
    await assertSucceeds(storage(null).ref('tenants/site-a/media/m1/photo.jpg').getDownloadURL());
  });

  it('nobody can upload directly with the client SDK', async () => {
    await assertFails(storage('alice').ref('tenants/site-a/media/m2/x.jpg').putString('x'));
  });

  it('non-media paths are private', async () => {
    await assertFails(storage('alice').ref('private/secret.txt').getDownloadURL());
  });
});
