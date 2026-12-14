import { applicationDefault, cert, getApps, initializeApp, type App } from 'firebase-admin/app';
import { getAuth, type Auth } from 'firebase-admin/auth';
import { FieldPath, getFirestore, type Firestore, type Query } from 'firebase-admin/firestore';
import { getStorage } from 'firebase-admin/storage';
import type { Blobs, Deps, Identity, ListEntriesOptions, Store } from '../deps.js';
import { configFromEnv } from '../deps.js';
import type {
  AuditEvent, ContentType, Entry, EntryVersion, Media, Member, Role, Site,
} from '../types.js';
import { conflict, unauthorized } from './errors.js';

/**
 * Credentials come ONLY from environment variables (Vercel project settings)
 * or Application Default Credentials. Never from a file in the repo.
 */
export function initFirebaseApp(env: NodeJS.ProcessEnv = process.env): App {
  const existing = getApps()[0];
  if (existing) return existing;

  const projectId = env.FIREBASE_PROJECT_ID;
  const clientEmail = env.FIREBASE_CLIENT_EMAIL;
  const privateKey = env.FIREBASE_PRIVATE_KEY?.replace(/\\n/g, '\n');
  const storageBucket = env.FIREBASE_STORAGE_BUCKET ?? (projectId ? `${projectId}.firebasestorage.app` : undefined);

  // Local demo against the Firebase emulators: no credentials needed (or allowed).
  if (env.FIRESTORE_EMULATOR_HOST) {
    const app = initializeApp({ projectId: projectId ?? 'demo-panelkit', storageBucket: storageBucket ?? 'demo-panelkit.appspot.com' });
    getFirestore(app).settings({ ignoreUndefinedProperties: true });
    return app;
  }

  const credential = clientEmail && privateKey && projectId
    ? cert({ projectId, clientEmail, privateKey })
    : applicationDefault();

  const app = initializeApp({ credential, projectId, storageBucket });
  getFirestore(app).settings({ ignoreUndefinedProperties: true });
  return app;
}

export class FirestoreStore implements Store {
  constructor(private readonly db: Firestore) {}

  private site(id: string) { return this.db.collection('tenants').doc(id); }
  private col(siteId: string, name: string) { return this.site(siteId).collection(name); }

  private static data<T>(snap: FirebaseFirestore.DocumentSnapshot): T | null {
    return snap.exists ? (snap.data() as T) : null;
  }

  async isPlatformAdmin(uid: string) {
    return (await this.db.collection('platformAdmins').doc(uid).get()).exists;
  }

  async getSite(id: string) { return FirestoreStore.data<Site>(await this.site(id).get()); }
  async listSites() {
    return (await this.db.collection('tenants').orderBy('name').get()).docs.map((d) => d.data() as Site);
  }
  async listSitesForUser(uid: string) {
    const snaps = await this.db.collectionGroup('members').where('uid', '==', uid).get();
    const refs = snaps.docs.map((d) => d.ref.parent.parent!).filter(Boolean);
    if (!refs.length) return [];
    const roles = new Map(snaps.docs.map((d) => [d.ref.parent.parent!.id, (d.data() as Member).role]));
    const sites = await this.db.getAll(...refs);
    return sites
      .filter((s) => s.exists)
      .map((s) => ({ site: s.data() as Site, role: roles.get(s.id) as Role }));
  }
  async createSite(site: Site, owner: Member) {
    await this.db.runTransaction(async (tx) => {
      const ref = this.site(site.id);
      if ((await tx.get(ref)).exists) throw conflict('That site ID is already taken');
      tx.set(ref, site);
      tx.set(ref.collection('members').doc(owner.uid), { ...owner, siteId: site.id });
    });
  }
  async updateSite(id: string, patch: Partial<Site>) { await this.site(id).update(patch); }
  async deleteSite(id: string) { await this.db.recursiveDelete(this.site(id)); }

  async getMember(siteId: string, uid: string) {
    return FirestoreStore.data<Member>(await this.col(siteId, 'members').doc(uid).get());
  }
  async listMembers(siteId: string) {
    return (await this.col(siteId, 'members').get()).docs.map((d) => d.data() as Member);
  }
  async putMember(siteId: string, m: Member) { await this.col(siteId, 'members').doc(m.uid).set({ ...m, siteId }); }
  async removeMember(siteId: string, uid: string) { await this.col(siteId, 'members').doc(uid).delete(); }

  async listTypes(siteId: string) {
    return (await this.col(siteId, 'contentTypes').orderBy('name').get()).docs.map((d) => d.data() as ContentType);
  }
  async getType(siteId: string, id: string) {
    return FirestoreStore.data<ContentType>(await this.col(siteId, 'contentTypes').doc(id).get());
  }
  async putType(siteId: string, t: ContentType) { await this.col(siteId, 'contentTypes').doc(t.id).set(t); }
  async deleteType(siteId: string, id: string) { await this.col(siteId, 'contentTypes').doc(id).delete(); }

  async listEntries(siteId: string, typeId: string, o: ListEntriesOptions) {
    let q: Query = this.col(siteId, 'entries').where('typeId', '==', typeId);
    if (o.publishedOnly) q = q.where('isPublished', '==', true);
    q = o.sort === 'order' ? q.orderBy('order', 'asc')
      : o.sort === '-publishedAt' ? q.orderBy('publishedAt', 'desc')
      : q.orderBy('updatedAt', 'desc');
    if (o.offset) q = q.offset(o.offset);
    return (await q.limit(o.limit).get()).docs.map((d) => d.data() as Entry);
  }
  async countEntries(siteId: string, typeId: string) {
    const agg = await this.col(siteId, 'entries').where('typeId', '==', typeId).count().get();
    return agg.data().count;
  }
  async getEntry(siteId: string, id: string) {
    return FirestoreStore.data<Entry>(await this.col(siteId, 'entries').doc(id).get());
  }
  async putEntry(siteId: string, e: Entry) { await this.col(siteId, 'entries').doc(e.id).set(e); }
  async deleteEntry(siteId: string, id: string) {
    await this.db.recursiveDelete(this.col(siteId, 'entries').doc(id));
  }
  async deleteEntriesOfType(siteId: string, typeId: string) {
    const snaps = await this.col(siteId, 'entries').where('typeId', '==', typeId).select(FieldPath.documentId()).get();
    for (const d of snaps.docs) await this.db.recursiveDelete(d.ref);
  }
  async setEntryOrders(siteId: string, orders: Array<{ id: string; order: number }>) {
    for (let i = 0; i < orders.length; i += 400) {
      const batch = this.db.batch();
      for (const { id, order } of orders.slice(i, i + 400)) batch.update(this.col(siteId, 'entries').doc(id), { order });
      await batch.commit();
    }
  }

  private versions(siteId: string, entryId: string) {
    return this.col(siteId, 'entries').doc(entryId).collection('versions');
  }
  async addVersion(siteId: string, v: EntryVersion) { await this.versions(siteId, v.entryId).doc(v.id).set(v); }
  async listVersions(siteId: string, entryId: string, limit: number) {
    return (await this.versions(siteId, entryId).orderBy('publishedAt', 'desc').limit(limit).get())
      .docs.map((d) => d.data() as EntryVersion);
  }
  async getVersion(siteId: string, entryId: string, vid: string) {
    return FirestoreStore.data<EntryVersion>(await this.versions(siteId, entryId).doc(vid).get());
  }

  async putMedia(siteId: string, m: Media) { await this.col(siteId, 'media').doc(m.id).set(m); }
  async getMedia(siteId: string, id: string) {
    return FirestoreStore.data<Media>(await this.col(siteId, 'media').doc(id).get());
  }
  async listMedia(siteId: string, limit: number) {
    return (await this.col(siteId, 'media').where('status', '==', 'ready').orderBy('createdAt', 'desc').limit(limit).get())
      .docs.map((d) => d.data() as Media);
  }
  async deleteMedia(siteId: string, id: string) { await this.col(siteId, 'media').doc(id).delete(); }

  async addAudit(siteId: string, e: AuditEvent) { await this.col(siteId, 'audit').doc(e.id).set(e); }
  async listAudit(siteId: string, limit: number) {
    return (await this.col(siteId, 'audit').orderBy('at', 'desc').limit(limit).get()).docs.map((d) => d.data() as AuditEvent);
  }
}

export class FirebaseIdentity implements Identity {
  constructor(private readonly auth: Auth, private readonly dashboardUrl: string) {}

  async verifyIdToken(token: string) {
    try {
      const t = await this.auth.verifyIdToken(token, true);
      if (!t.email) throw new Error('no email');
      return { uid: t.uid, email: t.email.toLowerCase() };
    } catch {
      throw unauthorized('Your session has expired. Please sign in again.');
    }
  }
  async getOrCreateUserByEmail(email: string) {
    try {
      const u = await this.auth.getUserByEmail(email);
      return { uid: u.uid, email, created: false };
    } catch (err) {
      if ((err as { code?: string }).code !== 'auth/user-not-found') throw err;
      const u = await this.auth.createUser({ email, emailVerified: false });
      return { uid: u.uid, email, created: true };
    }
  }
  async createSetupLink(email: string) {
    return this.auth.generatePasswordResetLink(email, { url: `${this.dashboardUrl}/login` });
  }
}

export class GcsBlobs implements Blobs {
  constructor(private readonly bucket: ReturnType<ReturnType<typeof getStorage>['bucket']>) {}

  async createUploadUrl(path: string, contentType: string, maxBytes: number) {
    const [url] = await this.bucket.file(path).getSignedUrl({
      version: 'v4',
      action: 'write',
      expires: Date.now() + 15 * 60 * 1000,
      contentType,
      extensionHeaders: { 'x-goog-content-length-range': `0,${maxBytes}` },
    });
    return url;
  }
  async stat(path: string) {
    try {
      const [m] = await this.bucket.file(path).getMetadata();
      return { size: Number(m.size ?? 0), contentType: String(m.contentType ?? '') };
    } catch (err) {
      if ((err as { code?: number }).code === 404) return null;
      throw err;
    }
  }
  async delete(path: string) { await this.bucket.file(path).delete({ ignoreNotFound: true }); }
  async deletePrefix(prefix: string) { await this.bucket.deleteFiles({ prefix, force: true }); }
  publicUrl(path: string) {
    return `https://firebasestorage.googleapis.com/v0/b/${this.bucket.name}/o/${encodeURIComponent(path)}?alt=media`;
  }
}

export function createFirebaseDeps(env: NodeJS.ProcessEnv = process.env): Deps {
  const app = initFirebaseApp(env);
  const config = configFromEnv(env);
  return {
    store: new FirestoreStore(getFirestore(app)),
    identity: new FirebaseIdentity(getAuth(app), config.dashboardUrl),
    blobs: new GcsBlobs(getStorage(app).bucket()),
    config,
  };
}
