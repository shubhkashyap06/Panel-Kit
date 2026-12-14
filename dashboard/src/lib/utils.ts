import { clsx, type ClassValue } from 'clsx';
import { twMerge } from 'tailwind-merge';
import type { ContentType, Entry, EntryData } from './types';

export function cn(...inputs: ClassValue[]) {
  return twMerge(clsx(inputs));
}

export function slugify(input: string, max = 40): string {
  return input
    .toLowerCase()
    .normalize('NFKD')
    .replace(/[̀-ͯ]/g, '')
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '')
    .slice(0, max)
    .replace(/-+$/g, '');
}

/** "Opening hours" → "openingHours" (valid field key). */
export function camelKey(label: string): string {
  const parts = label
    .normalize('NFKD')
    .replace(/[^\w\s]/g, ' ')
    .trim()
    .split(/\s+/)
    .filter(Boolean);
  const key = parts
    .map((p, i) => (i === 0 ? p.toLowerCase() : p[0]!.toUpperCase() + p.slice(1).toLowerCase()))
    .join('')
    .replace(/^[^a-z]+/, '');
  return key.slice(0, 40) || 'field';
}

const rtf = new Intl.RelativeTimeFormat(undefined, { numeric: 'auto' });
export function timeAgo(iso: string | null | undefined): string {
  if (!iso) return '—';
  const diff = (new Date(iso).getTime() - Date.now()) / 1000;
  const abs = Math.abs(diff);
  if (abs < 45) return 'just now';
  if (abs < 3600) return rtf.format(Math.round(diff / 60), 'minute');
  if (abs < 86400) return rtf.format(Math.round(diff / 3600), 'hour');
  if (abs < 86400 * 7) return rtf.format(Math.round(diff / 86400), 'day');
  return new Date(iso).toLocaleDateString(undefined, { day: 'numeric', month: 'short', year: 'numeric' });
}

export function fullDate(iso: string | null | undefined): string {
  if (!iso) return '';
  return new Date(iso).toLocaleString(undefined, { dateStyle: 'medium', timeStyle: 'short' });
}

export function formatBytes(n: number): string {
  if (n < 1024) return `${n} B`;
  if (n < 1024 * 1024) return `${(n / 1024).toFixed(0)} KB`;
  return `${(n / 1024 / 1024).toFixed(1)} MB`;
}

/** Best human title for an entry: the first non-empty text field. */
export function entryTitle(type: ContentType | undefined, data: EntryData | null | undefined): string {
  if (!type || !data) return 'Untitled';
  // A field that is obviously the title wins over whatever text field comes first (e.g. a web address).
  const named = ['title', 'name', 'heading', 'q', 'question', 'label'];
  const ordered = [...type.fields].sort((a, b) => {
    const ia = named.indexOf(a.key);
    const ib = named.indexOf(b.key);
    return (ia < 0 ? 99 : ia) - (ib < 0 ? 99 : ib);
  });
  for (const f of ordered) {
    const v = data[f.key];
    if ((f.type === 'text' || f.type === 'textarea') && typeof v === 'string' && v.trim()) return v.trim();
  }
  return 'Untitled';
}

export function entryStatus(e: Pick<Entry, 'isPublished' | 'hasUnpublishedChanges'>): 'published' | 'changed' | 'draft' {
  if (!e.isPublished) return 'draft';
  return e.hasUnpublishedChanges ? 'changed' : 'published';
}

export async function copy(text: string): Promise<boolean> {
  try {
    await navigator.clipboard.writeText(text);
    return true;
  } catch {
    return false;
  }
}

export const isMac = typeof navigator !== 'undefined' && /Mac|iPhone|iPad/.test(navigator.platform);
export const modKey = isMac ? '⌘' : 'Ctrl';
