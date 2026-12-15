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
  /** False on a fresh install: the first-run setup screen is shown until one exists. */
  hasPlatformAdmins(): Promise<boolean>;
  addPlatformAdmin(uid: string, email: string): Promise<void>;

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

  /** Bytes of uploaded files across ALL websites (one bucket = one free-tier allowance). */
  getStorageUsed(): Promise<number>;
  /** Adds (or with a negative number, subtracts) bytes from the running total. */
  addStorageUsed(delta: number): Promise<void>;

  addAudit(siteId: string, event: AuditEvent): Promise<void>;
  listAudit(siteId: string, limit: number): Promise<AuditEvent[]>;
}

export interface Identity {
  /** Verifies a Firebase ID token (including revocation). Throws on failure. */
  verifyIdToken(token: string): Promise<AuthUser>;
  getOrCreateUserByEmail(email: string): Promise<{ uid: string; email: string; created: boolean }>;
  /** A one-time link the invitee uses to set a password. */
  createSetupLink(email: string): Promise<string>;
  /** First-run setup: creates the account with this password, or sets it on an existing one. */
  setPasswordUser(email: string, password: string, displayName?: string): Promise<{ uid: string }>;
  /**
   * First-run setup: switch on email/password sign-in and (unless self-serve sign-up is wanted)
   * switch off public sign-up. Best effort: returns what the owner must do by hand if it failed.
   */
  prepareEmailSignIn(allowPublicSignUp: boolean): Promise<string | undefined>;
}

/**
 * File storage. Two upload styles:
 * - `direct`: the browser PUTs the file straight to storage with a signed URL (Cloud Storage).
 * - `chunked`: the browser sends the file to the API in parts, which stores them itself
 *   (Firestore, for projects on Firebase's free Spark plan, where Cloud Storage is unavailable).
 */
export interface Blobs {
  readonly uploadMode: 'direct' | 'chunked';
  /** For `direct`: signed URL for one PUT, limited to one content type and size. */
  createUploadUrl?(path: string, contentType: string, maxBytes: number): Promise<string>;
  /** For `chunked`: stores part `part` (0-based) of `parts`. */
  writeChunk?(path: string, part: number, parts: number, data: Buffer): Promise<void>;
  /** For `chunked`: the whole file, for serving through the public API. */
  read?(path: string): Promise<{ contentType: string; data: Buffer } | null>;
  /** Size and the content type actually stored (sniffed from the bytes for `chunked`). Null if incomplete. */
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
  /**
   * Hard cap on stored files across all websites. Defaults to 4.5 GB so the project
   * stays inside the free 5 GB of Cloud Storage (or Firestore's free 1 GiB with
   * MEDIA_STORAGE=firestore, where the default is 800 MB).
   */
  maxStorageBytes: number;
  /** Seconds websites may cache public responses. Lower = edits appear faster. */
  publicCacheSeconds: number;
  /** Public base URL of this API (used for links to files it serves itself). */
  publicApiUrl: string;
  /** Secret that the first-run setup screen asks for (SETUP_TOKEN). Unset = setup screen disabled. */
  setupToken?: string;
}

export interface Deps {
  store: Store;
  identity: Identity;
  blobs: Blobs;
  config: Config;
  now?: () => Date;
  /** HTTP client for outgoing webhooks (defaults to global fetch; replaced in tests). */
  fetch?: typeof fetch;
}

export function configFromEnv(env: NodeJS.ProcessEnv = process.env): Config {
  // On Vercel the dashboard is served by this same deployment, so its address is the default.
  const deployedUrl = env.VERCEL_PROJECT_PRODUCTION_URL ? `https://${env.VERCEL_PROJECT_PRODUCTION_URL}` : undefined;
  const dashboardUrl = (env.DASHBOARD_URL ?? deployedUrl ?? 'http://localhost:5173').replace(/\/$/, '');
  const origins = [...new Set([...(env.DASHBOARD_ORIGINS ?? dashboardUrl).split(','), ...(deployedUrl ? [deployedUrl] : [])]
    .map((s) => s.trim().replace(/\/$/, ''))
    .filter(Boolean))];
  return {
    dashboardOrigins: origins,
    dashboardUrl,
    allowSelfServeSites: env.ALLOW_SELF_SERVE_SITES === 'true',
    maxUploadBytes: Math.max(1, Number(env.MAX_UPLOAD_MB ?? 10)) * 1024 * 1024,
    maxStorageBytes: Math.max(1, Number(env.MAX_STORAGE_MB ?? (env.MEDIA_STORAGE === 'cloud-storage' ? 4608 : 800))) * 1024 * 1024,
    publicCacheSeconds: Math.max(0, Number(env.PUBLIC_CACHE_SECONDS ?? 10)),
    publicApiUrl: (env.PUBLIC_API_URL ?? deployedUrl ?? `http://localhost:${env.PORT ?? 4000}`).replace(/\/$/, ''),
    // Short codes are guessable; ignore them so the setup screen stays locked.
    setupToken: (env.SETUP_TOKEN?.trim().length ?? 0) >= 16 ? env.SETUP_TOKEN!.trim() : undefined,
  };
}
