/**
 * Helpers for files the API stores and serves itself (Firestore-backed storage).
 */

/** Bytes per stored part: under Firestore's 1 MiB document limit, with room for metadata. */
export const CHUNK_SIZE = 900 * 1024;

/**
 * The real type of a file, read from its first bytes. Uploads are rejected when
 * this disagrees with the declared type, so a renamed HTML/SVG/script file can't
 * be smuggled in as an "image".
 */
export function sniffContentType(head: Buffer): string {
  const b = head;
  const ascii = (start: number, end: number) => b.subarray(start, end).toString('latin1');
  if (b.length >= 3 && b[0] === 0xff && b[1] === 0xd8 && b[2] === 0xff) return 'image/jpeg';
  if (b.length >= 8 && b.subarray(0, 8).equals(Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]))) return 'image/png';
  if (b.length >= 6 && (ascii(0, 6) === 'GIF87a' || ascii(0, 6) === 'GIF89a')) return 'image/gif';
  if (b.length >= 12 && ascii(0, 4) === 'RIFF' && ascii(8, 12) === 'WEBP') return 'image/webp';
  if (b.length >= 12 && ascii(4, 8) === 'ftyp' && ['avif', 'avis'].includes(ascii(8, 12))) return 'image/avif';
  if (b.length >= 5 && ascii(0, 5) === '%PDF-') return 'application/pdf';
  return 'application/octet-stream';
}

/** `tenants/{siteId}/media/{mediaId}/{name}` → its parts, or null. */
export function parseMediaPath(path: string): { siteId: string; mediaId: string; name: string } | null {
  const m = /^tenants\/([^/]+)\/media\/([^/]+)\/([^/]+)$/.exec(path);
  return m ? { siteId: m[1]!, mediaId: m[2]!, name: m[3]! } : null;
}

/** Public URL of a file served by this API: /v1/sites/{siteId}/files/{mediaId}/{name}. */
export function apiFileUrl(publicApiUrl: string, path: string): string {
  const p = parseMediaPath(path);
  if (!p) return `${publicApiUrl}/v1/files/${encodeURIComponent(path)}`;
  return `${publicApiUrl}/v1/sites/${encodeURIComponent(p.siteId)}/files/${encodeURIComponent(p.mediaId)}/${encodeURIComponent(p.name)}`;
}
