import { API_URL, api, ApiError } from './api';
import { auth } from './firebase';
import type { Media } from './types';

export const ACCEPTED_UPLOADS = 'image/jpeg,image/png,image/webp,image/gif,image/avif,application/pdf';

/** Longest side, in pixels, that photos are scaled down to before upload. */
const MAX_IMAGE_SIDE = 2000;

type StartResponse =
  | { mediaId: string; mode: 'direct'; uploadUrl: string; headers: Record<string, string> }
  | { mediaId: string; mode: 'chunked'; chunkSize: number; parts: number };

/**
 * Uploads a file in one of two ways, chosen by the server:
 * - direct: the API returns a short-lived signed URL and the browser PUTs the
 *   file straight to Cloud Storage (Blaze plan).
 * - chunked: the browser sends the file to the API in parts, which stores them
 *   in Firestore (free Spark plan).
 * Either way the API then checks what actually arrived and marks it ready.
 */
export async function uploadFile(
  siteId: string,
  original: File,
  onProgress?: (fraction: number) => void,
): Promise<Media> {
  const file = await shrinkImage(original);
  const { data } = await api.post<{ data: StartResponse }>(`/sites/${siteId}/media/uploads`, {
    name: file.name, contentType: file.type, size: file.size,
  });

  if (data.mode === 'chunked') await sendChunks(siteId, data, file, onProgress);
  else await sendDirect(data, file, onProgress);

  const done = await api.post<{ data: Media }>(`/sites/${siteId}/media/${data.mediaId}/complete`, { alt: '' });
  return done.data;
}

function sendDirect(data: Extract<StartResponse, { mode: 'direct' }>, file: File, onProgress?: (f: number) => void) {
  return new Promise<void>((resolve, reject) => {
    const xhr = new XMLHttpRequest();
    xhr.open('PUT', data.uploadUrl);
    for (const [k, v] of Object.entries(data.headers)) xhr.setRequestHeader(k, v);
    xhr.upload.onprogress = (e) => { if (e.lengthComputable) onProgress?.(e.loaded / e.total); };
    xhr.onload = () => (xhr.status >= 200 && xhr.status < 300
      ? resolve()
      : reject(new ApiError(xhr.status, 'Upload was rejected by storage')));
    xhr.onerror = () => reject(new ApiError(0, 'Upload failed. Check your connection (and storage CORS settings).'));
    xhr.send(file);
  });
}

async function sendChunks(
  siteId: string,
  data: Extract<StartResponse, { mode: 'chunked' }>,
  file: File,
  onProgress?: (f: number) => void,
) {
  const user = auth().currentUser;
  if (!user) throw new ApiError(401, 'Please sign in again.');
  for (let part = 0; part < data.parts; part++) {
    const blob = file.slice(part * data.chunkSize, Math.min(file.size, (part + 1) * data.chunkSize));
    const token = await user.getIdToken();
    let res: Response | undefined;
    for (let attempt = 0; attempt < 3 && !res?.ok; attempt++) {
      try {
        res = await fetch(`${API_URL}/v1/admin/sites/${siteId}/media/${data.mediaId}/parts/${part}`, {
          method: 'PUT',
          headers: { Authorization: `Bearer ${token}`, 'Content-Type': 'application/octet-stream' },
          body: blob,
        });
        if (res.status >= 400 && res.status < 500) break; // not worth retrying
      } catch {
        res = undefined;
      }
    }
    if (!res?.ok) {
      const json = (await res?.json().catch(() => null)) as { error?: { message?: string } } | null;
      throw new ApiError(res?.status ?? 0, json?.error?.message ?? 'Upload failed. Check your connection and try again.');
    }
    onProgress?.((part + 1) / data.parts);
  }
}

/**
 * Scales large photos down and re-encodes them as WebP before upload, so pages
 * load fast and storage lasts. GIFs (may be animated), PDFs and small images are
 * sent untouched; so is anything the browser can't decode or that would grow.
 */
export async function shrinkImage(file: File): Promise<File> {
  if (!/^image\/(jpeg|png|webp|avif)$/.test(file.type) || typeof createImageBitmap !== 'function') return file;
  try {
    const bitmap = await createImageBitmap(file);
    const scale = Math.min(1, MAX_IMAGE_SIDE / Math.max(bitmap.width, bitmap.height));
    if (scale === 1 && file.size < 600 * 1024) { bitmap.close(); return file; }
    const w = Math.round(bitmap.width * scale);
    const h = Math.round(bitmap.height * scale);
    const canvas = document.createElement('canvas');
    canvas.width = w;
    canvas.height = h;
    const ctx = canvas.getContext('2d');
    if (!ctx) { bitmap.close(); return file; }
    ctx.imageSmoothingQuality = 'high';
    ctx.drawImage(bitmap, 0, 0, w, h);
    bitmap.close();
    const blob = await new Promise<Blob | null>((r) => canvas.toBlob(r, 'image/webp', 0.84));
    if (!blob || blob.type !== 'image/webp' || blob.size >= file.size) return file;
    const name = file.name.replace(/\.[^.]+$/, '') + '.webp';
    return new File([blob], name, { type: 'image/webp', lastModified: file.lastModified });
  } catch {
    return file;
  }
}
