// Mirrors api/src/types.ts — the API is the source of truth.

export type Role = 'owner' | 'editor';

export type FieldType =
  | 'text' | 'textarea' | 'richtext' | 'number' | 'boolean' | 'date'
  | 'image' | 'gallery' | 'link' | 'select' | 'list';

export interface Field {
  key: string;
  label: string;
  type: FieldType;
  required?: boolean;
  help?: string;
  options?: string[];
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
  entryCount?: number;
}

export type EntryData = Record<string, unknown>;

export interface Entry {
  id: string;
  typeId: string;
  draft: EntryData;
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
  allowedOrigins: string[];
  ownerUid: string;
  plan: 'free' | 'pro';
  createdAt: string;
  updatedAt: string;
  role: Role;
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

export interface Me {
  uid: string;
  email: string;
  isPlatformAdmin: boolean;
  canCreateSites: boolean;
}

export interface Starter {
  id: string;
  label: string;
  types: string[];
}

export interface ImageValue { url: string; alt?: string; mediaId?: string }
export interface LinkValue { label?: string; url: string }
