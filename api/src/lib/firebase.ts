import { applicationDefault, cert, getApps, initializeApp, type App } from 'firebase-admin/app';
import { getAuth, type Auth } from 'firebase-admin/auth';
import { FieldPath, FieldValue, getFirestore, type Firestore, type Query } from 'firebase-admin/firestore';
import { getStorage } from 'firebase-admin/storage';
import type { Blobs, Config, Deps, Identity, ListEntriesOptions, Store } from '../deps.js';
import { configFromEnv } from '../deps.js';
import { apiFileUrl, parseMediaPath, sniffContentType } from './files.js';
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
  async hasPlatformAdmins() {
    return !(await this.db.collection('platformAdmins').limit(1).get()).empty;
  }
  async addPlatformAdmin(uid: string, email: string) {
    await this.db.collection('platformAdmins').doc(uid).set({ email, since: new Date().toISOString() });
  }

  /**
   * Server-only settings (the rebuild hook URL, a bearer secret). Kept out of tenants/{id}
   * because members may read that document directly with the client SDK; siteSecrets/* falls
   * under the rules' final deny-all, so only this server (Admin SDK) can read it.
   */
  private secret(id: string) { return this.db.collection('siteSecrets').doc(id); }

  async getSite(id: string) {
    const [snap, secret] = await this.db.getAll(this.site(id), this.secret(id));
    const site = FirestoreStore.data<Site>(snap!);
    if (!site) return null;
    const hook = secret?.exists ? (secret.data() as { deployHook?: string | null }).deployHook : undefined;
    // Older sites may still have the hook on the tenant doc; it moves on the next update.
    return hook !== undefined ? { ...site, deployHook: hook } : site;
  }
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
      const { deployHook, ...rest } = site;
      tx.set(ref, rest);
      if (deployHook) tx.set(this.secret(site.id), { deployHook });
      tx.set(ref.collection('members').doc(owner.uid), { ...owner, siteId: site.id });
    });
  }
  async updateSite(id: string, patch: Partial<Site>) {
    const { deployHook, ...rest } = patch;
    const batch = this.db.batch();
    const update: Record<string, unknown> = { ...rest };
    if (deployHook !== undefined) {
      batch.set(this.secret(id), { deployHook }, { merge: true });
      update.deployHook = FieldValue.delete(); // take it off the member-readable doc
    }
    batch.update(this.site(id), update);
    await batch.commit();
  }
  async deleteSite(id: string) {
    await this.db.recursiveDelete(this.site(id));
    await this.secret(id).delete();
  }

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

  private usageDoc() { return this.db.collection('system').doc('storage'); }
  async getStorageUsed() {
    const snap = await this.usageDoc().get();
    return Math.max(0, Number(snap.get('bytes') ?? 0));
  }
  async addStorageUsed(delta: number) {
    if (!delta) return;
    await this.usageDoc().set({ bytes: FieldValue.increment(delta), updatedAt: new Date().toISOString() }, { merge: true });
  }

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
  async setPasswordUser(email: string, password: string, displayName?: string) {
    const name = displayName ? { displayName } : {};
    try {
      const u = await this.auth.getUserByEmail(email);
      await this.auth.updateUser(u.uid, { password, emailVerified: true, ...name });
      return { uid: u.uid };
    } catch (err) {
      if ((err as { code?: string }).code !== 'auth/user-not-found') throw err;
      const u = await this.auth.createUser({ email, password, emailVerified: true, ...name });
      return { uid: u.uid };
    }
  }
  async prepareEmailSignIn(allowPublicSignUp: boolean) {
    if (process.env.FIREBASE_AUTH_EMULATOR_HOST) return undefined;
    const app = this.auth.app;
    const projectId = app.options.projectId ?? process.env.FIREBASE_PROJECT_ID;
    try {
      const credential = app.options.credential;
      if (!credential || !projectId) throw new Error('no service-account credentials');
      const { access_token } = await credential.getAccessToken();
      const url = `https://identitytoolkit.googleapis.com/admin/v2/projects/${projectId}/config`;
      const headers = { Authorization: `Bearer ${access_token}`, 'Content-Type': 'application/json' };
      // Invite and password-reset links return to the dashboard, so its domain must be authorized.
      const current = await fetch(url, { headers, signal: AbortSignal.timeout(10_000) });
      if (!current.ok) throw new Error(`HTTP ${current.status}`);
      const domains = new Set(((await current.json()) as { authorizedDomains?: string[] }).authorizedDomains ?? []);
      domains.add(new URL(this.dashboardUrl).hostname);
      const mask = ['signIn.email.enabled', 'signIn.email.passwordRequired', 'client.permissions.disabledUserSignup', 'authorizedDomains'];
      const res = await fetch(`${url}?updateMask=${mask.join(',')}`, {
        method: 'PATCH',
        headers,
        body: JSON.stringify({
          signIn: { email: { enabled: true, passwordRequired: true } },
          client: { permissions: { disabledUserSignup: !allowPublicSignUp } },
          authorizedDomains: [...domains],
        }),
        signal: AbortSignal.timeout(10_000),
      });
      if (!res.ok) throw new Error(`HTTP ${res.status}`);
      return undefined;
    } catch (err) {
      console.error('Could not update Firebase Authentication settings:', err instanceof Error ? err.message : err);
      const console_ = `https://console.firebase.google.com/project/${projectId ?? '_'}/authentication`;
      return `Open ${console_}: click Get started if shown, then under Sign-in method enable Email/Password` +
        (allowPublicSignUp ? '.' : '; under Settings → User actions, turn off "Enable create (sign-up)".') +
        ` Under Settings → Authorized domains, add ${new URL(this.dashboardUrl).hostname}.`;
    }
  }
}

export class GcsBlobs implements Blobs {
  readonly uploadMode = 'direct' as const;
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

/**
 * Files stored in Firestore itself, for projects on the free Spark plan (where Cloud
 * Storage is not available). Each file is split into parts under 1 MiB:
 *   tenants/{siteId}/files/{mediaId}            { path, parts, sizes, contentType }
 *   tenants/{siteId}/files/{mediaId}/parts/{n}  { data: Bytes }
 * Files are served by the public API with long-lived cache headers, so a CDN
 * absorbs repeat views and Firestore reads stay low.
 */
export class FirestoreBlobs implements Blobs {
  readonly uploadMode = 'chunked' as const;
  constructor(private readonly db: Firestore, private readonly config: Pick<Config, 'publicApiUrl'>) {}

  private doc(path: string) {
    const p = parseMediaPath(path);
    if (!p) throw new Error(`Unsupported file path: ${path}`);
    return this.db.collection('tenants').doc(p.siteId).collection('files').doc(p.mediaId);
  }

  async writeChunk(path: string, part: number, parts: number, data: Buffer) {
    const ref = this.doc(path);
    await ref.collection('parts').doc(String(part)).set({ data });
    // merge:true deep-merges the sizes map, so parts can arrive in any order.
    const meta: Record<string, unknown> = { path, parts, sizes: { [String(part)]: data.length }, updatedAt: new Date().toISOString() };
    if (part === 0) meta.contentType = sniffContentType(data.subarray(0, 32));
    await ref.set(meta, { merge: true });
  }

  private async meta(path: string) {
    const snap = await this.doc(path).get();
    if (!snap.exists) return null;
    const m = snap.data() as { parts?: number; sizes?: Record<string, number>; contentType?: string };
    const parts = m.parts ?? 0;
    const sizes = m.sizes ?? {};
    if (!parts || Object.keys(sizes).length !== parts) return null; // still uploading
    const size = Object.values(sizes).reduce((a, b) => a + b, 0);
    return { parts, size, contentType: m.contentType ?? 'application/octet-stream' };
  }

  async stat(path: string) {
    const m = await this.meta(path);
    return m ? { size: m.size, contentType: m.contentType } : null;
  }

  async read(path: string) {
    const m = await this.meta(path);
    if (!m) return null;
    const snaps = await this.doc(path).collection('parts').get();
    const byIndex = new Map(snaps.docs.map((d) => [Number(d.id), d.get('data') as Buffer | Uint8Array]));
    const chunks: Buffer[] = [];
    for (let i = 0; i < m.parts; i++) {
      const c = byIndex.get(i);
      if (!c) return null;
      chunks.push(Buffer.from(c));
    }
    return { contentType: m.contentType, data: Buffer.concat(chunks) };
  }

  async delete(path: string) {
    await this.db.recursiveDelete(this.doc(path));
  }

  async deletePrefix(prefix: string) {
    const m = /^tenants\/([^/]+)\//.exec(prefix);
    if (m) await this.db.recursiveDelete(this.db.collection('tenants').doc(m[1]!).collection('files'));
  }

  publicUrl(path: string) {
    return apiFileUrl(this.config.publicApiUrl, path);
  }
}

export function createFirebaseDeps(env: NodeJS.ProcessEnv = process.env): Deps {
  const app = initFirebaseApp(env);
  const config = configFromEnv(env);
  const db = getFirestore(app);
  // MEDIA_STORAGE=cloud-storage needs the Blaze plan; the default works on the free Spark plan.
  const blobs: Blobs = env.MEDIA_STORAGE === 'cloud-storage'
    ? new GcsBlobs(getStorage(app).bucket())
    : new FirestoreBlobs(db, config);
  return {
    store: new FirestoreStore(db),
    identity: new FirebaseIdentity(getAuth(app), config.dashboardUrl),
    blobs,
    config,
  };
}
