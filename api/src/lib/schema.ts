import { randomUUID } from 'node:crypto';
import { z } from 'zod';
import {
  FIELD_TYPES, MAX_FIELD_DEPTH, type BlockVariant, type ContentType, type EntryData, type Field,
} from '../types.js';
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

const variantKeySchema = z
  .string()
  .trim()
  .regex(/^[a-z][a-zA-Z0-9_-]{0,39}$/, 'Block keys start with a letter and use letters, numbers, - or _');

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

/**
 * A rebuild webhook the API calls after publishing. HTTPS only, and never to an
 * IP address or local/internal host, so it can't be used to reach private networks.
 */
export const deployHookSchema = z
  .string()
  .trim()
  .max(500)
  .refine((v) => {
    try {
      const u = new URL(v);
      const h = u.hostname.toLowerCase();
      if (u.protocol !== 'https:' || u.username || u.password) return false;
      if (h === 'localhost' || h.endsWith('.localhost') || h.endsWith('.local') || h.endsWith('.internal')) return false;
      if (/^[\d.]+$/.test(h) || h.includes(':') || h.startsWith('[')) return false; // IPv4 / IPv6 literals
      return h.includes('.');
    } catch {
      return false;
    }
  }, 'Enter an https:// webhook URL on a public host');

/* ------------------------------------------------------------------ */
/* Content type definitions                                            */
/* ------------------------------------------------------------------ */

const CONTAINER_TYPES = new Set(['list', 'group', 'blocks']);

const fieldSchema: z.ZodType<Field, z.ZodTypeDef, unknown> = z.lazy(() =>
  z
    .object({
      key: fieldKeySchema,
      label: z.string().trim().min(1).max(80),
      type: z.enum(FIELD_TYPES),
      required: z.boolean().optional(),
      help: z.string().trim().max(500).optional(),
      options: z.array(z.string().trim().min(1).max(100)).max(100).optional(),
      fields: z.array(fieldSchema).max(60).optional(),
      variants: z.array(variantSchema).max(30).optional(),
      min: z.number().finite().optional(),
      max: z.number().finite().optional(),
      summary: fieldKeySchema.optional(),
    })
    .superRefine((f, ctx) => {
      if (f.type === 'select' && !f.options?.length) {
        ctx.addIssue({ code: 'custom', message: `"${f.label}" needs at least one option` });
      }
      if (f.type === 'list' || f.type === 'group') {
        if (!f.fields?.length) ctx.addIssue({ code: 'custom', message: `"${f.label}" needs at least one sub-field` });
        else if (hasDuplicateKeys(f.fields)) ctx.addIssue({ code: 'custom', message: `"${f.label}" has duplicate sub-field keys` });
      }
      if (f.type === 'blocks') {
        if (!f.variants?.length) ctx.addIssue({ code: 'custom', message: `"${f.label}" needs at least one block kind` });
        else if (hasDuplicateKeys(f.variants)) ctx.addIssue({ code: 'custom', message: `"${f.label}" has duplicate block kinds` });
      }
      if (f.min !== undefined && f.max !== undefined && f.min > f.max) {
        ctx.addIssue({ code: 'custom', message: `"${f.label}": minimum is larger than maximum` });
      }
    }),
);

const variantSchema: z.ZodType<BlockVariant, z.ZodTypeDef, unknown> = z.lazy(() =>
  z
    .object({
      key: variantKeySchema,
      label: z.string().trim().min(1).max(80),
      hint: z.string().trim().max(300).optional(),
      fields: z.array(fieldSchema).min(1).max(60),
    })
    .superRefine((v, ctx) => {
      if (hasDuplicateKeys(v.fields)) ctx.addIssue({ code: 'custom', message: `Block "${v.label}" has duplicate field keys` });
      if (v.fields.some((f) => f.key === 'type')) ctx.addIssue({ code: 'custom', message: `Block "${v.label}" can't have a field called "type"` });
    }),
);

function hasDuplicateKeys(items: { key: string }[]): boolean {
  return new Set(items.map((f) => f.key)).size !== items.length;
}

/** How many container levels deep a field list goes (a flat list of fields is depth 1). */
export function fieldDepth(fields: Field[]): number {
  let deepest = 1;
  for (const f of fields) {
    if (!CONTAINER_TYPES.has(f.type)) continue;
    const children = f.type === 'blocks' ? (f.variants ?? []).map((v) => v.fields) : [f.fields ?? []];
    for (const c of children) deepest = Math.max(deepest, 1 + fieldDepth(c));
  }
  return deepest;
}

function countFields(fields: Field[]): number {
  let n = 0;
  for (const f of fields) {
    n += 1 + countFields(f.fields ?? []);
    for (const v of f.variants ?? []) n += countFields(v.fields);
  }
  return n;
}

export const contentTypeInputSchema = z.object({
  id: typeIdSchema,
  name: z.string().trim().min(1).max(80),
  kind: z.enum(['collection', 'single']),
  description: z.string().trim().max(500).optional(),
  fields: z
    .array(fieldSchema)
    .min(1, 'Add at least one field')
    .max(80)
    .refine((f) => !hasDuplicateKeys(f), 'Field keys must be unique')
    .refine((f) => fieldDepth(f) <= MAX_FIELD_DEPTH, `Fields can nest at most ${MAX_FIELD_DEPTH} levels deep`)
    .refine((f) => countFields(f) <= 1500, 'This content type has too many fields'),
});
export type ContentTypeInput = z.infer<typeof contentTypeInputSchema>;

/* ------------------------------------------------------------------ */
/* Entry validation (generated from the content type)                  */
/* ------------------------------------------------------------------ */

export type ValidationMode = 'draft' | 'publish';

const imageSchema = z.object({
  url: z.string().trim().max(2048).refine(isSafeImageUrl, 'Image URL must be http(s) or a /path'),
  alt: z.string().trim().max(300).default(''),
  mediaId: z.string().max(64).optional(),
});

const fileSchema = z.object({
  url: z.string().trim().min(1).max(2048).refine((v) => isSafeUrl(v) && !v.startsWith('#'), 'File URL must be http(s) or a /path'),
  name: z.string().trim().max(200).default(''),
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

/** Accepts a YouTube watch/share/embed/shorts link or a bare ID and returns the ID. */
export function youtubeId(input: string): string {
  const v = input.trim();
  if (v === '' || /^[\w-]{11}$/.test(v)) return v;
  try {
    const u = new URL(v);
    const host = u.hostname.replace(/^(www\.|m\.)/, '');
    if (host === 'youtu.be') return u.pathname.slice(1, 12);
    if (host === 'youtube.com' || host === 'youtube-nocookie.com') {
      const fromQuery = u.searchParams.get('v');
      if (fromQuery) return fromQuery.slice(0, 11);
      const m = /^\/(?:embed|shorts|live|v)\/([\w-]{11})/.exec(u.pathname);
      if (m) return m[1]!;
    }
  } catch {
    /* not a URL */
  }
  return v;
}

const newShortId = () => randomUUID().replace(/-/g, '').slice(0, 10);

/** A string that must not be blank when required (values are stored exactly as typed). */
function textSchema(max: number, required: boolean, msg: string) {
  const s = z.string().max(max);
  return required ? s.refine((v) => v.trim().length > 0, msg) : s;
}

function valueSchema(f: Field, mode: ValidationMode): z.ZodTypeAny {
  const required = mode === 'publish' && f.required === true;
  const msg = `${f.label} is required`;
  let s: z.ZodTypeAny;

  switch (f.type) {
    case 'text':
      s = textSchema(2000, required, msg);
      break;
    case 'textarea':
      s = textSchema(100_000, required, msg);
      break;
    case 'richtext': {
      const base = z.string().max(200_000).transform(sanitizeRichText);
      s = required ? base.refine((v) => v.replace(/<[^>]*>/g, '').trim().length > 0, msg) : base;
      break;
    }
    case 'number': {
      let n = z.number().finite();
      if (f.min !== undefined) n = n.min(f.min, `${f.label} must be at least ${f.min}`);
      if (f.max !== undefined) n = n.max(f.max, `${f.label} must be at most ${f.max}`);
      s = n;
      break;
    }
    case 'boolean':
      s = z.boolean();
      break;
    case 'date':
      s = required ? dateSchema.refine((v) => v !== '', msg) : dateSchema;
      break;
    case 'image':
      s = imageSchema;
      break;
    case 'file':
      s = fileSchema;
      break;
    case 'gallery':
      s = required ? z.array(imageSchema).min(1, msg).max(500) : z.array(imageSchema).max(500);
      break;
    case 'link':
      s = required ? linkSchema.refine((l) => l.url !== '', msg) : linkSchema;
      break;
    case 'url': {
      const u = z.string().trim().max(2048).refine(isSafeUrl, 'Link must be http(s), mailto:, tel: or a /path');
      s = required ? u.refine((v) => v !== '', msg) : u;
      break;
    }
    case 'select': {
      const e = z.enum((f.options?.length ? f.options : ['']) as [string, ...string[]]);
      s = required ? e : z.union([e, z.literal('')]);
      break;
    }
    case 'color': {
      const hex = z.string().regex(/^#[0-9a-fA-F]{3,8}$/, 'Pick a colour');
      const any = f.options?.length ? z.union([z.enum(f.options as [string, ...string[]]), hex]) : hex;
      s = required ? any : z.union([any, z.literal('')]);
      break;
    }
    case 'youtube': {
      const y = z
        .string()
        .max(300)
        .transform(youtubeId)
        .refine((v) => v === '' || /^[\w-]{11}$/.test(v), 'Paste a YouTube link or video ID');
      s = required ? y.refine((v) => v !== '', msg) : y;
      break;
    }
    case 'id':
      s = z
        .string()
        .trim()
        .max(64)
        .regex(/^[A-Za-z0-9_-]*$/, 'Use letters, numbers, - or _')
        .transform((v) => v || newShortId());
      break;
    case 'strings': {
      const item = z.string().max(5000);
      s = required ? z.array(item).min(1, msg).max(1000) : z.array(item).max(1000);
      break;
    }
    case 'group':
      s = z.object(shapeFor(f.fields ?? [], mode)).strip();
      break;
    case 'list': {
      const item = z.object(shapeFor(f.fields ?? [], mode)).strip();
      s = required ? z.array(item).min(1, msg).max(1000) : z.array(item).max(1000);
      break;
    }
    case 'blocks': {
      const items = (f.variants ?? []).map((v) =>
        z.object({ type: z.literal(v.key), ...shapeFor(v.fields, mode) }).strip());
      const item: z.ZodTypeAny = items.length >= 2
        ? z.discriminatedUnion('type', items as unknown as [
          z.ZodDiscriminatedUnionOption<'type'>, z.ZodDiscriminatedUnionOption<'type'>, ...z.ZodDiscriminatedUnionOption<'type'>[],
        ])
        : items[0] ?? z.never();
      s = required ? z.array(item).min(1, msg).max(300) : z.array(item).max(300);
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
      const where = labelFor(type.fields, issue.path, data);
      const blank = issue.message === `${lastLabel(where)} is required`;
      fields[path] ??= missing || blank
        ? `${where} is required`
        : issue.path.length > 1 ? `${where}: ${issue.message}` : issue.message;
    }
    const first = Object.values(fields)[0] ?? 'Invalid content';
    throw badRequest(mode === 'publish' ? `Can't publish yet: ${first}` : first, { fields });
  }
  return stripUndefined(result.data) as EntryData;
}

const lastLabel = (where: string) => where.split(' › ').pop() ?? where;

/**
 * Human label for an issue path like ["years", 2, "toppers", 0, "name"]
 * → "Results by year › Toppers › Name". Block kinds are resolved from the data.
 */
function labelFor(fields: Field[], path: (string | number)[], data: unknown): string {
  const labels: string[] = [];
  let current: Field[] | undefined = fields;
  let value: unknown = data;
  for (let i = 0; i < path.length; i++) {
    const p = path[i]!;
    if (typeof p === 'number') {
      value = Array.isArray(value) ? value[p] : undefined;
      continue;
    }
    const f: Field | undefined = current?.find((x) => x.key === p);
    value = value && typeof value === 'object' ? (value as Record<string, unknown>)[p] : undefined;
    if (!f) break;
    labels.push(f.label);
    if (f.type === 'blocks') {
      // The next step is an index; that block's own `type` picks its variant.
      current = undefined;
      const idx = path[i + 1];
      const item = Array.isArray(value) && typeof idx === 'number' ? (value[idx] as { type?: string } | undefined) : undefined;
      const v: BlockVariant | undefined = (f.variants ?? []).find((x) => x.key === item?.type);
      if (v) { labels.push(v.label); current = v.fields; }
    } else {
      current = f.fields;
    }
  }
  return labels.join(' › ') || String(path[0] ?? 'Field');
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
