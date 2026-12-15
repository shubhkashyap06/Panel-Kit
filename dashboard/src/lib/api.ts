import { auth } from './firebase';

// Unset in a production build = the API serves this dashboard, so it is on the same address.
export const API_URL = String(import.meta.env.VITE_API_URL ?? (import.meta.env.DEV ? 'http://localhost:4000' : '')).replace(/\/$/, '');
/** Absolute API address, for snippets pasted into other websites. */
export const PUBLIC_API_URL = API_URL || window.location.origin;

export class ApiError extends Error {
  constructor(
    public readonly status: number,
    message: string,
    /** Per-field validation messages keyed by field path, when the API returns them. */
    public readonly fields?: Record<string, string>,
  ) {
    super(message);
  }
}

async function request<T>(method: string, path: string, body?: unknown): Promise<T> {
  const user = auth().currentUser;
  if (!user) throw new ApiError(401, 'Please sign in again.');
  const token = await user.getIdToken();

  let res: Response;
  try {
    res = await fetch(`${API_URL}/v1/admin${path}`, {
      method,
      headers: {
        Authorization: `Bearer ${token}`,
        ...(body !== undefined ? { 'Content-Type': 'application/json' } : {}),
      },
      body: body !== undefined ? JSON.stringify(body) : undefined,
    });
  } catch {
    throw new ApiError(0, "Can't reach the server. Check your connection and try again.");
  }

  if (res.status === 204) return undefined as T;
  const json = (await res.json().catch(() => null)) as
    | { error?: { message?: string; details?: { fields?: Record<string, string> } } }
    | null;
  if (!res.ok) {
    throw new ApiError(res.status, json?.error?.message ?? `Request failed (${res.status})`, json?.error?.details?.fields);
  }
  return json as T;
}

export const api = {
  get: <T>(path: string) => request<T>('GET', path),
  post: <T>(path: string, body: unknown = {}) => request<T>('POST', path, body),
  put: <T>(path: string, body: unknown) => request<T>('PUT', path, body),
  patch: <T>(path: string, body: unknown) => request<T>('PATCH', path, body),
  del: <T = void>(path: string, body?: unknown) => request<T>('DELETE', path, body),
};

export function errorMessage(err: unknown): string {
  if (err instanceof ApiError) return err.message;
  if (err instanceof Error) return err.message;
  return 'Something went wrong';
}
