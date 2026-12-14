import {
  createContext, useCallback, useContext, useEffect, useMemo, useRef, useState, type ReactNode,
} from 'react';
import {
  createClient, type CollectionOptions, type Entry, type PanelKitClient,
} from './index';

export * from './index';

const Ctx = createContext<PanelKitClient | null>(null);

export function PanelKitProvider({
  siteId, apiUrl, children,
}: { siteId: string; apiUrl: string; children: ReactNode }) {
  const client = useMemo(() => createClient({ siteId, apiUrl }), [siteId, apiUrl]);
  return <Ctx.Provider value={client}>{children}</Ctx.Provider>;
}

export function usePanelKit(): PanelKitClient {
  const c = useContext(Ctx);
  if (!c) throw new Error('PanelKit hooks must be used inside <PanelKitProvider>');
  return c;
}

export interface QueryState<T> {
  data: T;
  loading: boolean;
  error: Error | null;
  refresh: () => void;
}

interface LiveOptions {
  /** Poll for changes so published edits appear without a reload. */
  live?: boolean;
  /** Poll interval in ms (default 15s). */
  interval?: number;
}

function useLoader<T>(load: () => Promise<T>, initial: T, key: string, live?: LiveOptions): QueryState<T> {
  const client = usePanelKit();
  const [data, setData] = useState<T>(initial);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<Error | null>(null);
  const [nonce, setNonce] = useState(0);
  const loadRef = useRef(load);
  loadRef.current = load;

  useEffect(() => {
    let cancelled = false;
    setLoading(true);
    const onData = (d: T) => { if (!cancelled) { setData(d); setError(null); setLoading(false); } };
    const onError = (e: unknown) => { if (!cancelled) { setError(e instanceof Error ? e : new Error(String(e))); setLoading(false); } };

    if (live?.live) {
      const stop = client.subscribe(() => loadRef.current(), onData, live.interval, onError);
      return () => { cancelled = true; stop(); };
    }
    loadRef.current().then(onData, onError);
    return () => { cancelled = true; };
  }, [client, key, nonce, live?.live, live?.interval]);

  const refresh = useCallback(() => setNonce((n) => n + 1), []);
  return { data, loading, error, refresh };
}

/** Published items of a collection. */
export function useCollection<T extends object = Record<string, unknown>>(
  typeId: string,
  options: CollectionOptions & LiveOptions = {},
): QueryState<Entry<T>[]> & { hasMore: boolean } {
  const client = usePanelKit();
  const { live, interval, ...query } = options;
  const [hasMore, setHasMore] = useState(false);
  const key = `c:${typeId}:${JSON.stringify(query)}`;
  const state = useLoader(
    () => client.collection<T>(typeId, query).then((r) => { setHasMore(r.hasMore); return r.data; }),
    [] as Entry<T>[],
    key,
    { live, interval },
  );
  return { ...state, hasMore };
}

/** A single page's published fields (null until published). */
export function useSingle<T extends object = Record<string, unknown>>(typeId: string, options: LiveOptions = {}) {
  const client = usePanelKit();
  return useLoader(() => client.single<T>(typeId), null as Entry<T> | null, `s:${typeId}`, options);
}

/** One published collection item (null if missing). */
export function useEntry<T extends object = Record<string, unknown>>(typeId: string, entryId: string, options: LiveOptions = {}) {
  const client = usePanelKit();
  return useLoader(() => client.entry<T>(typeId, entryId), null as Entry<T> | null, `e:${typeId}:${entryId}`, options);
}

/** Renders sanitized rich-text HTML from PanelKit (sanitized server-side on save). */
export function RichText({ html, className }: { html: unknown; className?: string }) {
  return <div className={className} dangerouslySetInnerHTML={{ __html: typeof html === 'string' ? html : '' }} />;
}
