/** Core domain types shared by every PanelKit API module. */

export type Role = 'owner' | 'editor';

export const FIELD_TYPES = [
  'text',
  'textarea',
  'richtext',
  'number',
  'boolean',
  'date',
  'image',
  'gallery',
  'link',
  'select',
  'list',
  /** Plain link string: https://…, mailto:, tel: or a /path. */
  'url',
  /** A list of plain strings. */
  'strings',
  /** A set of sub-fields stored as one object. */
  'group',
  /** Page sections: a list of items, each one of several block kinds ("variants"). */
  'blocks',
  /** A colour name from the site palette (`options`) or a hex colour. */
  'color',
  /** A YouTube video, stored as its 11-character ID. */
  'youtube',
  /** An uploaded document such as a PDF. */
  'file',
  /** A short stable identifier, generated when left empty. */
  'id',
] as const;
export type FieldType = (typeof FIELD_TYPES)[number];

export interface Field {
  key: string;
  label: string;
  type: FieldType;
  required?: boolean;
  help?: string;
  /** Allowed values for `select` (and palette names for `color`). */
  options?: string[];
  /** Sub-fields for `list` and `group`. These may nest (see MAX_FIELD_DEPTH). */
  fields?: Field[];
  /** Block kinds for `blocks`. */
  variants?: BlockVariant[];
  /** Bounds for `number`. */
  min?: number;
  max?: number;
  /** For `list`: the sub-field used as each item's title in the editor. */
  summary?: string;
}

/** One kind of block in a `blocks` field. Stored items carry `type: key`. */
export interface BlockVariant {
  key: string;
  label: string;
  hint?: string;
  fields: Field[];
}

/** How deeply group/list/blocks fields may nest inside each other. */
export const MAX_FIELD_DEPTH = 5;

export interface ContentType {
  id: string;
  name: string;
  kind: 'collection' | 'single';
  description?: string;
  fields: Field[];
  createdAt: string;
  updatedAt: string;
}

export type EntryData = Record<string, unknown>;

export interface Entry {
  id: string;
  typeId: string;
  /** Working copy edited in the dashboard. Never served publicly. */
  draft: EntryData;
  /** Snapshot served to websites. Null until first publish. */
  published: EntryData | null;
  isPublished: boolean;
  hasUnpublishedChanges: boolean;
  order: number;
  createdAt: string;
  updatedAt: string;
  publishedAt: string | null;
  updatedBy: string;
}

export interface EntryVersion {
  id: string;
  entryId: string;
  data: EntryData;
  publishedAt: string;
  publishedBy: string;
}

export interface Site {
  id: string;
  name: string;
  /** Origins allowed to call the public API from a browser. `*` allows any. */
  allowedOrigins: string[];
  ownerUid: string;
  plan: 'free' | 'pro';
  /**
   * Optional "rebuild" webhook (e.g. a Vercel/Netlify deploy hook) called after
   * published content changes, for statically built websites. Secret: only
   * owners ever see whether it is set, never the URL itself.
   */
  deployHook?: string | null;
  lastRebuildAt?: string | null;
  createdAt: string;
  updatedAt: string;
}

export interface Member {
  uid: string;
  email: string;
  role: Role;
  addedAt: string;
}

export interface Media {
  id: string;
  path: string;
  url: string;
  name: string;
  contentType: string;
  size: number;
  alt: string;
  status: 'pending' | 'ready';
  createdAt: string;
  createdBy: string;
}

export interface AuditEvent {
  id: string;
  at: string;
  actorUid: string;
  actorEmail: string;
  action: string;
  target: string;
  meta?: Record<string, unknown>;
}

export interface AuthUser {
  uid: string;
  email: string;
}
