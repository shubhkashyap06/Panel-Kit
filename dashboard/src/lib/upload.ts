import { api, ApiError } from './api';
import type { Media } from './types';

export const ACCEPTED_UPLOADS = 'image/jpeg,image/png,image/webp,image/gif,image/avif,application/pdf';

/**
 * Direct-to-storage upload:
 * 1. API checks permissions, type and size, and returns a short-lived signed URL.
 * 2. The browser PUTs the file straight to Firebase Storage (never through our server).
 * 3. API verifies what actually landed and marks it ready.
 */
export async function uploadFile(
  siteId: string,
  file: File,
  onProgress?: (fraction: number) => void,
): Promise<Media> {
  const { data } = await api.post<{
    data: { mediaId: string; uploadUrl: string; headers: Record<string, string> };
  }>(`/sites/${siteId}/media/uploads`, { name: file.name, contentType: file.type, size: file.size });

  await new Promise<void>((resolve, reject) => {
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

  const done = await api.post<{ data: Media }>(`/sites/${siteId}/media/${data.mediaId}/complete`, { alt: '' });
  return done.data;
}
