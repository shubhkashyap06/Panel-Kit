import { z } from 'zod';
import { FIELD_TYPES, type ContentType, type EntryData, type Field } from '../types.js';
import { badRequest } from './errors.js';
import { isSafeImageUrl, isSafeUrl, sanitizeRichText } from './sanitize.js';

/* ------------------------------------------------------------------ */
/* Identifiers                                                         */
/* ------------------------------------------------------------------ */

const RESERVED_SITE_IDS = new Set(['admin', 'api', 'www', 'app', 'v1', 'sites', 'panelkit', 'static']);

export const siteIdSchema = z
  .string()
  .trim()
  .regex(/^[a-z0-9](?:[a-z0-9-]{1,38}[a-z0-9])$/, 'Use 3–40 lowercase letters, numbers or dashes')
  .refine((v) => !RESERVED_SITE_IDS.has(v), 'This site ID is reserved');

export const typeIdSchema = z
  .string()
  .trim()
  .regex(/^[a-z][a-z0-9-]{0,39}$/, 'Use lowercase letters, numbers or dashes, starting with a letter');

const fieldKeySchema = z
  .string()
  .trim()
  .regex(/^[a-z][a-zA-Z0-9_]{0,39}$/, 'Field keys start with a letter and use letters, numbers or _');

export const originSchema = z
  .string()
  .trim()
  .refine((v) => {
    if (v === '*') return true;
    try {
      const u = new URL(v);
      return (u.protocol === 'https:' || u.protocol === 'http:') && u.origin === v.replace(/\/$/, '');
    } catch {
      return false;
    }
  }, 'Enter an origin like https://example.com (no path)')
  .transform((v) => (v === '*' ? v : new URL(v).origin));

/* ------------------------------------------------------------------ */
/* Content type definitions                                            */
/* ------------------------------------------------------------------ */

const baseField = z.object({
  key: fieldKeySchema,
  label: z.string().trim().min(1).max(80),
  type: z.enum(FIELD_TYPES),
  required: z.boolean().optional(),
  help: z.string().trim().max(300).optional(),
  options: z.array(z.string().trim().min(1).max(100)).max(100).optional(),
});

const subFieldSchema = baseField.superRefine((f, ctx) => {
  if (f.type === 'list') ctx.addIssue({ code: 'custom', message: 'Lists cannot contain other lists' });
  if (f.type === 'select' && !f.options?.length)
    ctx.addIssue({ code: 'custom', message: `"${f.label}" needs at least one option` });
});

const fieldSchema = baseField
  .extend({ fields: z.array(subFieldSchema).max(30).optional() })
  .superRefine((f, ctx) => {
    if (f.type === 'select' && !f.options?.length)
      ctx.addIssue({ code: 'custom', message: `"${f.label}" needs at least one option` });
    if (f.type === 'list') {
      if (!f.fields?.length) ctx.addIssue({ code: 'custom', message: `"${f.label}" needs at least one sub-field` });
      else if (hasDuplicateKeys(f.fields)) ctx.addIssue({ code: 'custom', message: `"${f.label}" has duplicate sub-field keys` });
    }
  });

function hasDuplicateKeys(fields: { key: string }[]): boolean {
  return new Set(fields.map((f) => f.key)).size !== fields.length;
}

export const contentTypeInputSchema = z.object({
  id: typeIdSchema,
  name: z.string().trim().min(1).max(80),
  kind: z.enum(['collection', 'single']),
  description: z.string().trim().max(300).optional(),
  fields: z
    .array(fieldSchema)
    .min(1, 'Add at least one field')
    .max(50)
    .refine((f) => !hasDuplicateKeys(f), 'Field keys must be unique'),
});
export type ContentTypeInput = z.infer<typeof contentTypeInputSchema>;

/* ------------------------------------------------------------------ */
/* Entry validation (generated from the content type)                  */
/* ------------------------------------------------------------------ */

export type ValidationMode = 'draft' | 'publish';

const imageSchema = z.object({
  url: z.string().trim().max(2048).refine(isSafeImageUrl, 'Image URL must be http(s)'),
  alt: z.string().trim().max(300).default(''),
  mediaId: z.string().max(64).optional(),
});

const linkSchema = z.object({
  label: z.string().trim().max(200).default(''),
  url: z.string().trim().max(2048).refine(isSafeUrl, 'Link must be http(s), mailto:, tel: or a /path'),
});

const dateSchema = z
  .string()
  .trim()
  .refine((v) => v === '' || !Number.isNaN(Date.parse(v)), 'Invalid date');

function valueSchema(f: Field, mode: ValidationMode): z.ZodTypeAny {
  const required = mode === 'publish' && f.required === true;
  const msg = `${f.label} is required`;
  let s: z.ZodTypeAny;

  switch (f.type) {
    case 'text':
      s = required ? z.string().trim().min(1, msg).max(500) : z.string().trim().max(500);
      break;
    case 'textarea':
      s = required ? z.string().trim().min(1, msg).max(5000) : z.string().trim().max(5000);
      break;
    case 'richtext': {
      const base = z.string().max(100_000).transform(sanitizeRichText);
      s = required ? base.refine((v) => v.replace(/<[^>]*>/g, '').trim().length > 0, msg) : base;
      break;
    }
    case 'number':
      s = z.number().finite();
      break;
    case 'boolean':
      s = z.boolean();
      break;
    case 'date':
      s = required ? dateSchema.refine((v) => v !== '', msg) : dateSchema;
      break;
    case 'image':
      s = imageSchema;
      break;
    case 'gallery':
      s = required ? z.array(imageSchema).min(1, msg).max(200) : z.array(imageSchema).max(200);
      break;
    case 'link':
      s = required ? linkSchema.refine((l) => l.url !== '', msg) : linkSchema;
      break;
    case 'select':
      s = z.enum((f.options ?? ['']) as [string, ...string[]]);
      break;
    case 'list': {
      const item = z.object(shapeFor(f.fields ?? [], mode)).strip();
      s = required ? z.array(item).min(1, msg).max(200) : z.array(item).max(200);
      break;
    }
  }
  return required ? s : s.nullable().optional();
}

function shapeFor(fields: Field[], mode: ValidationMode): Record<string, z.ZodTypeAny> {
  const shape: Record<string, z.ZodTypeAny> = {};
  for (const f of fields) shape[f.key] = valueSchema(f, mode);
  return shape;
}

export function buildEntrySchema(type: Pick<ContentType, 'fields'>, mode: ValidationMode) {
  return z.object(shapeFor(type.fields, mode)).strip();
}

/** Validates and cleans entry data. Throws a 400 with per-field messages on failure. */
export function validateEntryData(type: Pick<ContentType, 'fields'>, data: unknown, mode: ValidationMode): EntryData {
  const result = buildEntrySchema(type, mode).safeParse(data ?? {});
  if (!result.success) {
    const fields: Record<string, string> = {};
    for (const issue of result.error.issues) {
      const path = issue.path.join('.') || '_';
      const missing = issue.code === 'invalid_type' && (issue.received === 'undefined' || issue.received === 'null');
      fields[path] ??= missing ? `${labelFor(type.fields, issue.path)} is required` : issue.message;
    }
    const first = Object.values(fields)[0] ?? 'Invalid content';
    throw badRequest(mode === 'publish' ? `Can't publish yet: ${first}` : first, { fields });
  }
  return stripUndefined(result.data) as EntryData;
}

/** Human label for an issue path like ["hours", 2, "day"] → "Opening hours › Day". */
function labelFor(fields: Field[], path: (string | number)[]): string {
  const top = fields.find((f) => f.key === path[0]);
  if (!top) return String(path[0] ?? 'Field');
  const subKey = path.find((p, i) => i > 0 && typeof p === 'string');
  const sub = subKey ? top.fields?.find((f) => f.key === subKey) : undefined;
  return sub ? `${top.label} › ${sub.label}` : top.label;
}

/** Firestore rejects `undefined`; drop it recursively. */
export function stripUndefined<T>(value: T): T {
  if (Array.isArray(value)) return value.map(stripUndefined) as T;
  if (value && typeof value === 'object') {
    const out: Record<string, unknown> = {};
    for (const [k, v] of Object.entries(value)) if (v !== undefined) out[k] = stripUndefined(v);
    return out as T;
  }
  return value;
}

/** Parses a request body with a zod schema, converting failures to a 400. */
export function parseBody<S extends z.ZodTypeAny>(schema: S, body: unknown): z.infer<S> {
  const r = schema.safeParse(body);
  if (!r.success) {
    const issue = r.error.issues[0];
    const where = issue?.path.length ? `${issue.path.join('.')}: ` : '';
    throw badRequest(`${where}${issue?.message ?? 'Invalid request'}`, r.error.flatten());
  }
  return r.data;
}
