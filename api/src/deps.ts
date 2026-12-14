import type {
  AuditEvent, AuthUser, ContentType, Entry, EntryVersion, Media, Member, Role, Site,
} from './types.js';

export type EntrySort = 'order' | '-publishedAt' | '-updatedAt';

export interface ListEntriesOptions {
  publishedOnly?: boolean;
  limit: number;
  offset: number;
  sort: EntrySort;
}

/**
 * Persistence boundary. Routes only talk to this interface, so the API can be
 * tested against an in-memory store and run in production on Firestore.
 */
export interface Store {
  isPlatformAdmin(uid: string): Promise<boolean>;

  getSite(siteId: string): Promise<Site | null>;
  listSites(): Promise<Site[]>;
  listSitesForUser(uid: string): Promise<Array<{ site: Site; role: Role }>>;
  /** Creates the site and its first owner atomically. Throws 409 if the ID exists. */
  createSite(site: Site, owner: Member): Promise<void>;
  updateSite(siteId: string, patch: Partial<Omit<Site, 'id'>>): Promise<void>;
  deleteSite(siteId: string): Promise<void>;

  getMember(siteId: string, uid: string): Promise<Member | null>;
  listMembers(siteId: string): Promise<Member[]>;
  putMember(siteId: string, member: Member): Promise<void>;
  removeMember(siteId: string, uid: string): Promise<void>;

  listTypes(siteId: string): Promise<ContentType[]>;
  getType(siteId: string, typeId: string): Promise<ContentType | null>;
  putType(siteId: string, type: ContentType): Promise<void>;
  deleteType(siteId: string, typeId: string): Promise<void>;

  listEntries(siteId: string, typeId: string, opts: ListEntriesOptions): Promise<Entry[]>;
  countEntries(siteId: string, typeId: string): Promise<number>;
  getEntry(siteId: string, entryId: string): Promise<Entry | null>;
  putEntry(siteId: string, entry: Entry): Promise<void>;
  deleteEntry(siteId: string, entryId: string): Promise<void>;
  deleteEntriesOfType(siteId: string, typeId: string): Promise<void>;
  setEntryOrders(siteId: string, orders: Array<{ id: string; order: number }>): Promise<void>;

  addVersion(siteId: string, version: EntryVersion): Promise<void>;
  listVersions(siteId: string, entryId: string, limit: number): Promise<EntryVersion[]>;
  getVersion(siteId: string, entryId: string, versionId: string): Promise<EntryVersion | null>;

  putMedia(siteId: string, media: Media): Promise<void>;
  getMedia(siteId: string, mediaId: string): Promise<Media | null>;
  listMedia(siteId: string, limit: number): Promise<Media[]>;
  deleteMedia(siteId: string, mediaId: string): Promise<void>;

  addAudit(siteId: string, event: AuditEvent): Promise<void>;
  listAudit(siteId: string, limit: number): Promise<AuditEvent[]>;
}

export interface Identity {
  /** Verifies a Firebase ID token (including revocation). Throws on failure. */
  verifyIdToken(token: string): Promise<AuthUser>;
  getOrCreateUserByEmail(email: string): Promise<{ uid: string; email: string; created: boolean }>;
  /** A one-time link the invitee uses to set a password. */
  createSetupLink(email: string): Promise<string>;
}

export interface Blobs {
  /** Signed URL for a direct browser → storage PUT, limited to one content type and size. */
  createUploadUrl(path: string, contentType: string, maxBytes: number): Promise<string>;
  stat(path: string): Promise<{ size: number; contentType: string } | null>;
  delete(path: string): Promise<void>;
  deletePrefix(prefix: string): Promise<void>;
  publicUrl(path: string): string;
}

export interface Config {
  /** Browser origins allowed to call the admin API (the dashboard). */
  dashboardOrigins: string[];
  dashboardUrl: string;
  /** If false, only platform admins can create new sites. */
  allowSelfServeSites: boolean;
  maxUploadBytes: number;
  /** Seconds websites may cache public responses. Lower = edits appear faster. */
  publicCacheSeconds: number;
}

export interface Deps {
  store: Store;
  identity: Identity;
  blobs: Blobs;
  config: Config;
  now?: () => Date;
}

export function configFromEnv(env: NodeJS.ProcessEnv = process.env): Config {
  const dashboardUrl = (env.DASHBOARD_URL ?? 'http://localhost:5173').replace(/\/$/, '');
  const origins = (env.DASHBOARD_ORIGINS ?? dashboardUrl)
    .split(',')
    .map((s) => s.trim().replace(/\/$/, ''))
    .filter(Boolean);
  return {
    dashboardOrigins: origins,
    dashboardUrl,
    allowSelfServeSites: env.ALLOW_SELF_SERVE_SITES === 'true',
    maxUploadBytes: Math.max(1, Number(env.MAX_UPLOAD_MB ?? 10)) * 1024 * 1024,
    publicCacheSeconds: Math.max(0, Number(env.PUBLIC_CACHE_SECONDS ?? 10)),
  };
}
