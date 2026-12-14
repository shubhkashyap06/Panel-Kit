/**
 * @panelkit/client — read published content from a PanelKit site.
 *
 *   const cms = createClient({ siteId: 'my-site', apiUrl: 'https://api.example.com' });
 *   const { data } = await cms.collection('news', { limit: 3 });
 */

export interface ClientOptions {
  siteId: string;
  apiUrl: string;
  /** Custom fetch (e.g. for Next.js revalidation options or tests). */
  fetch?: typeof fetch;
}

export interface EntryMeta {
  order: number;
  publishedAt: string | null;
}

export type Entry<T extends object = Record<string, unknown>> = T & { id: string; _meta: EntryMeta };

export interface CollectionOptions {
  limit?: number;
  offset?: number;
  sort?: 'order' | '-publishedAt';
}

export interface CollectionResult<T extends object> {
  data: Entry<T>[];
  limit: number;
  offset: number;
  hasMore: boolean;
}

export interface ContentTypeInfo {
  id: string;
  name: string;
  kind: 'collection' | 'single';
  fields: Array<{ key: string; label: string; type: string; required?: boolean }>;
}

export interface Image { url: string; alt?: string }
export interface Link { label?: string; url: string }

export class PanelKitError extends Error {
  constructor(public readonly status: number, message: string) {
    super(message);
    this.name = 'PanelKitError';
  }
}

export function createClient(options: ClientOptions) {
  if (!options.siteId) throw new Error('PanelKit: siteId is required');
  if (!options.apiUrl) throw new Error('PanelKit: apiUrl is required');
  const doFetch = options.fetch ?? globalThis.fetch.bind(globalThis);
  const base = `${options.apiUrl.replace(/\/$/, '')}/v1/sites/${encodeURIComponent(options.siteId)}`;

  async function get<T>(path: string): Promise<T> {
    const res = await doFetch(base + path, { headers: { Accept: 'application/json' } });
    if (!res.ok) {
      const body = (await res.json().catch(() => null)) as { error?: { message?: string } } | null;
      throw new PanelKitError(res.status, body?.error?.message ?? `Request failed (${res.status})`);
    }
    return (await res.json()) as T;
  }

  const enc = encodeURIComponent;

  const client = {
    /** All content types and their fields. */
    types: () => get<{ data: ContentTypeInfo[] }>('/types').then((r) => r.data),

    /** Published items in a collection, in the order editors set (or newest first). */
    collection: <T extends object = Record<string, unknown>>(typeId: string, o: CollectionOptions = {}) => {
      const q = new URLSearchParams();
      if (o.limit !== undefined) q.set('limit', String(o.limit));
      if (o.offset !== undefined) q.set('offset', String(o.offset));
      if (o.sort) q.set('sort', o.sort);
      const qs = q.toString();
      return get<CollectionResult<T>>(`/content/${enc(typeId)}${qs ? `?${qs}` : ''}`);
    },

    /** One published item from a collection, or null if it doesn't exist / isn't published. */
    entry: async <T extends object = Record<string, unknown>>(typeId: string, entryId: string) => {
      try {
        return (await get<{ data: Entry<T> }>(`/content/${enc(typeId)}/${enc(entryId)}`)).data;
      } catch (e) {
        if (e instanceof PanelKitError && e.status === 404) return null;
        throw e;
      }
    },

    /** A single page's published fields, or null if it hasn't been published yet. */
    single: async <T extends object = Record<string, unknown>>(typeId: string) => {
      try {
        return (await get<{ data: Entry<T> }>(`/single/${enc(typeId)}`)).data;
      } catch (e) {
        if (e instanceof PanelKitError && e.status === 404) return null;
        throw e;
      }
    },

    /**
     * Re-runs `load` every `intervalMs` (and when the tab becomes visible) and calls `onData`
     * when the result changes. Returns an unsubscribe function.
     */
    subscribe<T>(load: () => Promise<T>, onData: (data: T) => void, intervalMs = 15_000, onError?: (e: unknown) => void) {
      let last = '';
      let stopped = false;
      const tick = async () => {
        if (stopped) return;
        try {
          const data = await load();
          const snap = JSON.stringify(data);
          if (snap !== last) { last = snap; onData(data); }
        } catch (e) {
          onError?.(e);
        }
      };
      const timer = setInterval(() => {
        if (typeof document === 'undefined' || document.visibilityState === 'visible') void tick();
      }, intervalMs);
      const onVisible = () => { if (document.visibilityState === 'visible') void tick(); };
      if (typeof document !== 'undefined') document.addEventListener('visibilitychange', onVisible);
      void tick();
      return () => {
        stopped = true;
        clearInterval(timer);
        if (typeof document !== 'undefined') document.removeEventListener('visibilitychange', onVisible);
      };
    },
  };

  return client;
}

export type PanelKitClient = ReturnType<typeof createClient>;
