import type { Blobs, Identity, ListEntriesOptions, Store } from '../deps.js';
import type {
  AuditEvent, AuthUser, ContentType, Entry, EntryVersion, Media, Member, Role, Site,
} from '../types.js';
import { conflict, unauthorized } from './errors.js';
import { apiFileUrl, sniffContentType } from './files.js';

const clone = <T>(v: T): T => structuredClone(v);

/** In-memory Store used by tests and local demos. Mirrors Firestore semantics closely enough for routing logic. */
export class MemoryStore implements Store {
  platformAdmins = new Set<string>();
  sites = new Map<string, Site>();
  members = new Map<string, Map<string, Member>>();
  types = new Map<string, Map<string, ContentType>>();
  entries = new Map<string, Map<string, Entry>>();
  versions = new Map<string, EntryVersion[]>();
  media = new Map<string, Map<string, Media>>();
  audit = new Map<string, AuditEvent[]>();

  private bucket<T>(m: Map<string, Map<string, T>>, siteId: string): Map<string, T> {
    let b = m.get(siteId);
    if (!b) m.set(siteId, (b = new Map()));
    return b;
  }

  async isPlatformAdmin(uid: string) { return this.platformAdmins.has(uid); }
  async hasPlatformAdmins() { return this.platformAdmins.size > 0; }
  async addPlatformAdmin(uid: string) { this.platformAdmins.add(uid); }

  async getSite(id: string) { const s = this.sites.get(id); return s ? clone(s) : null; }
  async listSites() { return [...this.sites.values()].map(clone); }
  async listSitesForUser(uid: string) {
    const out: Array<{ site: Site; role: Role }> = [];
    for (const [siteId, ms] of this.members) {
      const m = ms.get(uid);
      const site = this.sites.get(siteId);
      if (m && site) out.push({ site: clone(site), role: m.role });
    }
    return out;
  }
  async createSite(site: Site, owner: Member) {
    if (this.sites.has(site.id)) throw conflict('That site ID is already taken');
    this.sites.set(site.id, clone(site));
    this.bucket(this.members, site.id).set(owner.uid, clone(owner));
  }
  async updateSite(id: string, patch: Partial<Site>) {
    const s = this.sites.get(id);
    if (s) this.sites.set(id, { ...s, ...clone(patch), id });
  }
  async deleteSite(id: string) {
    this.sites.delete(id);
    for (const m of [this.members, this.types, this.entries, this.media]) m.delete(id);
    this.audit.delete(id);
    for (const k of [...this.versions.keys()]) if (k.startsWith(`${id}/`)) this.versions.delete(k);
  }

  async getMember(siteId: string, uid: string) { const m = this.members.get(siteId)?.get(uid); return m ? clone(m) : null; }
  async listMembers(siteId: string) { return [...this.bucket(this.members, siteId).values()].map(clone); }
  async putMember(siteId: string, m: Member) { this.bucket(this.members, siteId).set(m.uid, clone(m)); }
  async removeMember(siteId: string, uid: string) { this.members.get(siteId)?.delete(uid); }

  async listTypes(siteId: string) {
    return [...this.bucket(this.types, siteId).values()].map(clone).sort((a, b) => a.name.localeCompare(b.name));
  }
  async getType(siteId: string, id: string) { const t = this.types.get(siteId)?.get(id); return t ? clone(t) : null; }
  async putType(siteId: string, t: ContentType) { this.bucket(this.types, siteId).set(t.id, clone(t)); }
  async deleteType(siteId: string, id: string) { this.types.get(siteId)?.delete(id); }

  async listEntries(siteId: string, typeId: string, o: ListEntriesOptions) {
    let list = [...this.bucket(this.entries, siteId).values()].filter((e) => e.typeId === typeId);
    if (o.publishedOnly) list = list.filter((e) => e.isPublished);
    const cmp: Record<string, (a: Entry, b: Entry) => number> = {
      order: (a, b) => a.order - b.order,
      '-publishedAt': (a, b) => (b.publishedAt ?? '').localeCompare(a.publishedAt ?? ''),
      '-updatedAt': (a, b) => b.updatedAt.localeCompare(a.updatedAt),
    };
    list.sort(cmp[o.sort]);
    return list.slice(o.offset, o.offset + o.limit).map(clone);
  }
  async countEntries(siteId: string, typeId: string) {
    return [...this.bucket(this.entries, siteId).values()].filter((e) => e.typeId === typeId).length;
  }
  async getEntry(siteId: string, id: string) { const e = this.entries.get(siteId)?.get(id); return e ? clone(e) : null; }
  async putEntry(siteId: string, e: Entry) { this.bucket(this.entries, siteId).set(e.id, clone(e)); }
  async deleteEntry(siteId: string, id: string) {
    this.entries.get(siteId)?.delete(id);
    this.versions.delete(`${siteId}/${id}`);
  }
  async deleteEntriesOfType(siteId: string, typeId: string) {
    for (const e of [...this.bucket(this.entries, siteId).values()]) if (e.typeId === typeId) await this.deleteEntry(siteId, e.id);
  }
  async setEntryOrders(siteId: string, orders: Array<{ id: string; order: number }>) {
    const b = this.bucket(this.entries, siteId);
    for (const { id, order } of orders) { const e = b.get(id); if (e) e.order = order; }
  }

  async addVersion(siteId: string, v: EntryVersion) {
    const k = `${siteId}/${v.entryId}`;
    this.versions.set(k, [clone(v), ...(this.versions.get(k) ?? [])]);
  }
  async listVersions(siteId: string, entryId: string, limit: number) {
    return (this.versions.get(`${siteId}/${entryId}`) ?? []).slice(0, limit).map(clone);
  }
  async getVersion(siteId: string, entryId: string, vid: string) {
    const v = (this.versions.get(`${siteId}/${entryId}`) ?? []).find((x) => x.id === vid);
    return v ? clone(v) : null;
  }

  async putMedia(siteId: string, m: Media) { this.bucket(this.media, siteId).set(m.id, clone(m)); }
  async getMedia(siteId: string, id: string) { const m = this.media.get(siteId)?.get(id); return m ? clone(m) : null; }
  async listMedia(siteId: string, limit: number) {
    return [...this.bucket(this.media, siteId).values()]
      .filter((m) => m.status === 'ready')
      .sort((a, b) => b.createdAt.localeCompare(a.createdAt))
      .slice(0, limit).map(clone);
  }
  async deleteMedia(siteId: string, id: string) { this.media.get(siteId)?.delete(id); }

  storageUsed = 0;
  async getStorageUsed() { return Math.max(0, this.storageUsed); }
  async addStorageUsed(delta: number) { this.storageUsed += delta; }

  async addAudit(siteId: string, e: AuditEvent) { this.audit.set(siteId, [clone(e), ...(this.audit.get(siteId) ?? [])]); }
  async listAudit(siteId: string, limit: number) { return (this.audit.get(siteId) ?? []).slice(0, limit).map(clone); }
}

/** Token → user map. Tests register a token per fake user. */
export class MemoryIdentity implements Identity {
  tokens = new Map<string, AuthUser>();
  users = new Map<string, string>(); // email -> uid

  addUser(token: string, user: AuthUser) {
    this.tokens.set(token, user);
    this.users.set(user.email, user.uid);
  }
  async verifyIdToken(token: string) {
    const u = this.tokens.get(token);
    if (!u) throw unauthorized('Invalid session');
    return u;
  }
  async getOrCreateUserByEmail(email: string) {
    const existing = this.users.get(email);
    if (existing) return { uid: existing, email, created: false };
    const uid = `uid_${this.users.size + 1}_${email.split('@')[0]}`;
    this.users.set(email, uid);
    return { uid, email, created: true };
  }
  async createSetupLink(email: string) { return `https://example.test/setup?email=${encodeURIComponent(email)}`; }
  passwords = new Map<string, string>(); // email -> password (tests only)
  signInPrepared: boolean | undefined;
  async setPasswordUser(email: string, password: string) {
    const { uid } = await this.getOrCreateUserByEmail(email);
    this.passwords.set(email, password);
    return { uid };
  }
  async prepareEmailSignIn(allowPublicSignUp: boolean) { this.signInPrepared = !allowPublicSignUp; return undefined; }
}

export class MemoryBlobs implements Blobs {
  files = new Map<string, { size: number; contentType: string }>();
  /** Parts received in chunked mode. */
  chunks = new Map<string, { parts: number; data: Map<number, Buffer> }>();

  constructor(readonly uploadMode: 'direct' | 'chunked' = 'direct', private readonly apiUrl = 'https://api.example.test') {}

  async createUploadUrl(path: string, contentType: string, maxBytes: number) {
    return `https://upload.example.test/${encodeURIComponent(path)}?ct=${encodeURIComponent(contentType)}&max=${maxBytes}`;
  }
  async writeChunk(path: string, part: number, parts: number, data: Buffer) {
    const c = this.chunks.get(path) ?? { parts, data: new Map<number, Buffer>() };
    c.parts = parts;
    c.data.set(part, Buffer.from(data));
    this.chunks.set(path, c);
    if (c.data.size === parts) {
      const all = Buffer.concat([...Array(parts).keys()].map((i) => c.data.get(i)!));
      this.files.set(path, { size: all.length, contentType: sniffContentType(all.subarray(0, 32)) });
    }
  }
  async read(path: string) {
    const c = this.chunks.get(path);
    const f = this.files.get(path);
    if (!c || !f) return null;
    return { contentType: f.contentType, data: Buffer.concat([...Array(c.parts).keys()].map((i) => c.data.get(i)!)) };
  }
  async stat(path: string) { return this.files.get(path) ?? null; }
  async delete(path: string) { this.files.delete(path); this.chunks.delete(path); }
  async deletePrefix(prefix: string) {
    for (const k of [...this.files.keys()]) if (k.startsWith(prefix)) this.files.delete(k);
    for (const k of [...this.chunks.keys()]) if (k.startsWith(prefix)) this.chunks.delete(k);
  }
  publicUrl(path: string) {
    return this.uploadMode === 'chunked' ? apiFileUrl(this.apiUrl, path) : `https://cdn.example.test/${path}`;
  }
}
