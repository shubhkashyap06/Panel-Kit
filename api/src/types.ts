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
] as const;
export type FieldType = (typeof FIELD_TYPES)[number];

export interface Field {
  key: string;
  label: string;
  type: FieldType;
  required?: boolean;
  help?: string;
  /** Allowed values for `select`. */
  options?: string[];
  /** Sub-fields for `list` (one level deep; nested lists are not allowed). */
  fields?: Field[];
}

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
