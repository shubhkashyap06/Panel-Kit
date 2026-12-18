import {
  ArrowRight, Check, ChevronDown, CloudUpload, ExternalLink, FileText, Globe, Laptop, MousePointerClick, Plus, RotateCw, Rows3, Smartphone, Tablet,
} from 'lucide-react';
import { useCallback, useEffect, useMemo, useRef, useState, type FormEvent } from 'react';
import { Link } from 'react-router-dom';
import { toast } from 'sonner';
import { useSiteContext } from '@/components/SiteLayout';
import { Button, ButtonLink } from '@/components/ui/button';
import { Menu, MenuContent, MenuItem, MenuLabel, MenuSeparator, MenuTrigger } from '@/components/ui/menu';
import { ConfirmDialog } from '@/components/ui/dialog';
import { EmptyState, LoadingRows, Spinner, StatusPill } from '@/components/ui/misc';
import { Segmented, Switch } from '@/components/ui/switch';
import { useEntries, useTypes } from '@/lib/queries';
import type { ContentType, EntryData } from '@/lib/types';
import { cn, entryStatus, entryTitle, timeAgo } from '@/lib/utils';
import { DEVELOPER_TOOLS } from '@/lib/features';
import { EntryEditor } from './EntryEditorPage';

type Device = 'desktop' | 'tablet' | 'mobile';
const DEVICE_WIDTH: Record<Device, string> = { desktop: '100%', tablet: '820px', mobile: '390px' };

interface Selection { typeId: string; entryId?: string; field?: string }
type Connection = 'waiting' | 'connected' | 'missing';

/** Messages the embed script sends from inside the preview frame. */
interface FrameMessage {
  source?: string;
  siteId?: string;
  type?: string;
  path?: unknown;
  types?: unknown;
  /** The website's own pages (its menu), so editors can move around without typing paths. */
  pages?: unknown;
  typeId?: unknown;
  entryId?: unknown;
  field?: unknown;
}

interface SitePage { path: string; label: string; group?: string }

/** Keeps only well-formed, same-site paths from the frame's page list. */
function readPages(raw: unknown): SitePage[] {
  if (!Array.isArray(raw)) return [];
  const seen = new Set<string>();
  const out: SitePage[] = [];
  for (const p of raw.slice(0, 200)) {
    if (!p || typeof p !== 'object') continue;
    const { path, label, group } = p as Record<string, unknown>;
    if (typeof path !== 'string' || !path.startsWith('/') || path.startsWith('//') || path.length > 300) continue;
    const key = `${typeof group === 'string' ? group : ''}\n${path}`;
    if (seen.has(key)) continue;
    seen.add(key);
    out.push({
      path,
      label: (typeof label === 'string' && label.trim() ? label.trim() : path).slice(0, 80),
      group: typeof group === 'string' && group.trim() ? group.trim().slice(0, 60) : undefined,
    });
  }
  return out;
}

/** Same page, ignoring a trailing slash. */
const samePath = (a: string, b: string) => (a.replace(/\/+$/, '') || '/') === (b.replace(/\/+$/, '') || '/');

/**
 * The client's real website in a frame, with click-to-edit.
 * The embed script inside the frame talks to this page with postMessage, locked to
 * the exact origins on both sides; drafts stream in as you type and nothing is
 * public until you press Publish.
 */
export function LivePage() {
  const { site, siteId, isOwner } = useSiteContext();
  const types = useTypes(siteId);
  const origins = useMemo(() => site.allowedOrigins.filter((o) => /^https?:\/\//.test(o)), [site.allowedOrigins]);
  const storeKey = `pk-live:${siteId}`;

  const [origin, setOrigin] = useState(() => {
    const saved = localStorage.getItem(storeKey);
    // Dashboard served from the website itself (e.g. example.com/admin): show that same site.
    if (origins.includes(window.location.origin)) return window.location.origin;
    return saved && origins.includes(saved) ? saved : origins[0] ?? '';
  });
  const [path, setPath] = useState('/');
  const [src, setSrc] = useState(() => (origin ? `${origin}/` : ''));
  const [frameKey, setFrameKey] = useState(0);
  const [device, setDevice] = useState<Device>('desktop');
  const [editMode, setEditMode] = useState(true);
  const [connection, setConnection] = useState<Connection>('waiting');
  const [pageTypes, setPageTypes] = useState<string[]>([]);
  const [sitePages, setSitePages] = useState<SitePage[]>([]);
  const [sel, setSel] = useState<Selection | null>(null);
  const [pending, setPending] = useState<(() => void) | null>(null);
  /** Set while the website rebuilds after a publish: when it started, and the build seen then. */
  const [updating, setUpdating] = useState<{ since: number; baseline: string | null } | null>(null);
  const [now, setNow] = useState(() => Date.now());

  const frame = useRef<HTMLIFrameElement>(null);
  const dirty = useRef(false);
  const editModeRef = useRef(editMode);
  editModeRef.current = editMode;
  /** Last draft sent, re-sent if the frame reloads or navigates while editing. */
  const lastDraft = useRef<{ typeId: string; entryId: string; data: EntryData | null } | null>(null);

  const typeById = useMemo(() => new Map((types.data ?? []).map((t) => [t.id, t])), [types.data]);

  const post = useCallback((msg: Record<string, unknown>) => {
    const w = frame.current?.contentWindow;
    if (w && origin) w.postMessage({ source: 'panelkit', ...msg }, origin);
  }, [origin]);

  /** Runs `action` now, or after confirming if the open editor has unsaved changes. */
  const guard = useCallback((action: () => void) => {
    if (dirty.current) setPending(() => action);
    else action();
  }, []);

  const clearDraft = useCallback(() => {
    const d = lastDraft.current;
    if (d) post({ type: 'draft', typeId: d.typeId, entryId: d.entryId, data: null });
    lastDraft.current = null;
    dirty.current = false;
  }, [post]);

  const select = useCallback((s: Selection) => {
    const type = typeById.get(s.typeId);
    const next = type?.kind === 'single' ? { ...s, entryId: s.typeId } : s;
    setSel((cur) => {
      if (cur && cur.typeId === next.typeId && cur.entryId === next.entryId) {
        return next.field && next.field !== cur.field ? next : cur; // same entry: just refocus
      }
      if (dirty.current) {
        setPending(() => () => { clearDraft(); post({ type: 'refresh' }); setSel(next); });
        return cur;
      }
      clearDraft();
      return next;
    });
  }, [typeById, clearDraft, post]);

  const closeEditor = useCallback(() => guard(() => {
    clearDraft();
    post({ type: 'refresh' });
    setSel(null);
  }), [guard, clearDraft, post]);

  const readBuild = useCallback(async (): Promise<string | null> => {
    try {
      const r = await fetch(`${origin}/panelkit-build.json?t=${Date.now()}`, { cache: 'no-store' });
      if (!r.ok) return null;
      const j = (await r.json()) as { builtAt?: unknown };
      return typeof j.builtAt === 'string' ? j.builtAt : null;
    } catch {
      return null;
    }
  }, [origin]);

  const startUpdating = useCallback(async () => {
    const since = Date.now();
    setUpdating({ since, baseline: null });
    const baseline = await readBuild();
    setUpdating((u) => (u && u.since === since ? { since, baseline } : u));
  }, [readBuild]);

  // While updating: tick the timer, and poll the site until a build newer than the publish is online.
  useEffect(() => {
    if (!updating) return;
    const tick = window.setInterval(() => setNow(Date.now()), 1000);
    const poll = window.setInterval(async () => {
      const elapsed = Date.now() - updating.since;
      const built = await readBuild();
      const fresh = !!built && built !== updating.baseline && Date.parse(built) > updating.since - 5000;
      // Sites without the build marker: reload once after a typical build time.
      const fallback = !built && elapsed > 90_000;
      if (fresh || fallback) {
        setUpdating(null);
        setConnection('waiting');
        setFrameKey((k) => k + 1);
        if (fresh) toast.success('Your website is updated', { description: 'The preview now shows the live version.' });
      } else if (elapsed > 8 * 60_000) {
        setUpdating(null);
        toast.warning('Still updating', { description: 'The website is taking longer than usual. Reload the preview in a minute.' });
      }
    }, 5000);
    return () => { window.clearInterval(tick); window.clearInterval(poll); };
  }, [updating, readBuild]);

  // Messages from the embed script inside the frame.
  useEffect(() => {
    function onMessage(e: MessageEvent) {
      if (e.source !== frame.current?.contentWindow || e.origin !== origin) return;
      const m = e.data as FrameMessage;
      if (!m || m.source !== 'panelkit' || m.siteId !== siteId) return;
      if (m.type === 'hello') {
        setConnection('connected');
        setPageTypes(Array.isArray(m.types) ? m.types.filter((t): t is string => typeof t === 'string') : []);
        if (typeof m.path === 'string') setPath(m.path);
        const pages = readPages(m.pages);
        if (pages.length) setSitePages(pages);
        post({ type: 'edit', enabled: editModeRef.current });
        const d = lastDraft.current;
        if (d?.data) post({ type: 'draft', ...d });
      } else if (m.type === 'select' && typeof m.typeId === 'string') {
        select({
          typeId: m.typeId,
          entryId: typeof m.entryId === 'string' ? m.entryId : undefined,
          field: typeof m.field === 'string' ? m.field : undefined,
        });
      }
    }
    window.addEventListener('message', onMessage);
    return () => window.removeEventListener('message', onMessage);
  }, [origin, siteId, post, select]);

  useEffect(() => { post({ type: 'edit', enabled: editMode }); }, [editMode, post]);
  useEffect(() => { if (origin) localStorage.setItem(storeKey, origin); }, [origin, storeKey]);

  function onFrameLoad() {
    setConnection((c) => (c === 'connected' ? c : 'waiting'));
    window.setTimeout(() => setConnection((c) => (c === 'waiting' ? 'missing' : c)), 3000);
  }

  function openPage(raw: string) {
    const p = raw.trim() ? (raw.trim().startsWith('/') ? raw.trim() : `/${raw.trim()}`) : '/';
    setPath(p);
    setConnection('waiting');
    setSrc(`${origin}${p}`);
    setFrameKey((k) => k + 1);
  }

  function go(e?: FormEvent) {
    e?.preventDefault();
    openPage(path);
  }

  /** The page list, grouped the way the website's menu groups it. */
  const pageGroups = useMemo(() => {
    const groups = new Map<string, SitePage[]>();
    for (const p of sitePages) {
      const g = p.group ?? '';
      groups.set(g, [...(groups.get(g) ?? []), p]);
    }
    return [...groups.entries()];
  }, [sitePages]);

  // Stream form edits into the frame (lightly debounced so typing stays smooth).
  const timer = useRef<number>();
  const onData = useCallback((data: EntryData, entryId: string) => {
    if (!sel) return;
    const d = { typeId: sel.typeId, entryId, data };
    lastDraft.current = d;
    window.clearTimeout(timer.current);
    timer.current = window.setTimeout(() => post({ type: 'draft', ...d }), 90);
  }, [sel, post]);
  const onDirty = useCallback((d: boolean) => { dirty.current = d; }, []);

  if (!origins.length) {
    return (
      <div className="mx-auto max-w-[1060px] px-5 pt-10 sm:px-8">
        <EmptyState
          icon={<Globe />}
          title="Add your website first"
          description="The live editor shows your real website. Add its address under Allowed websites, then come back here."
          action={isOwner ? <ButtonLink to={`/s/${siteId}/settings`} variant="primary">Open settings</ButtonLink> : undefined}
        />
      </div>
    );
  }

  const selType = sel ? typeById.get(sel.typeId) : undefined;

  return (
    <div className="flex h-[calc(100dvh-48px)] gap-3 p-3 lg:h-[100dvh] lg:pl-0">
      {/* Browser */}
      <section className="flex min-w-0 flex-1 flex-col overflow-hidden rounded-2xl border border-line bg-surface shadow-card">
        <div className="flex items-center gap-2 border-b border-line px-3 py-2">
          {sitePages.length > 0 && (
            <Menu>
              <MenuTrigger asChild>
                <Button variant="ghost" size="sm" className="h-8 shrink-0 gap-1.5 rounded-full bg-sunken px-3" aria-label="Go to a page">
                  <FileText className="size-3.5" />
                  <span className="hidden sm:inline">Pages</span>
                  <ChevronDown className="size-3.5 text-ink-3" />
                </Button>
              </MenuTrigger>
              <MenuContent className="max-h-[min(70vh,560px)] w-64 overflow-y-auto">
                {pageGroups.map(([group, pages], i) => (
                  <div key={group || '_'}>
                    {i > 0 && <MenuSeparator />}
                    {group && <MenuLabel>{group}</MenuLabel>}
                    {pages.map((p) => (
                      <MenuItem
                        key={`${group}:${p.path}`}
                        onSelect={() => openPage(p.path)}
                        icon={samePath(p.path, path) ? <Check /> : <span className="size-4" />}
                      >
                        <span className="min-w-0 flex-1 truncate">{p.label}</span>
                      </MenuItem>
                    ))}
                  </div>
                ))}
              </MenuContent>
            </Menu>
          )}
          <form onSubmit={go} className="flex h-8 min-w-[140px] flex-1 items-center rounded-full bg-sunken pl-3 pr-1 text-sm focus-within:ring-2 focus-within:ring-accent/30">
            <Globe className="mr-2 size-3.5 shrink-0 text-ink-3" />
            {origins.length > 1 ? (
              <select
                aria-label="Website"
                value={origin}
                onChange={(e) => { setOrigin(e.target.value); setConnection('waiting'); setSrc(`${e.target.value}${path}`); setFrameKey((k) => k + 1); }}
                className="max-w-[45%] shrink-0 truncate bg-transparent text-ink-2 outline-none"
              >
                {origins.map((o) => <option key={o} value={o}>{o.replace(/^https?:\/\//, '')}</option>)}
              </select>
            ) : (
              <span className="shrink-0 text-ink-3">{origin.replace(/^https?:\/\//, '')}</span>
            )}
            <input
              aria-label="Page path"
              value={path}
              onChange={(e) => setPath(e.target.value)}
              spellCheck={false}
              className="min-w-0 flex-1 bg-transparent text-ink outline-none"
            />
            <Button type="submit" variant="ghost" size="icon-sm" className="rounded-full" aria-label="Go"><ArrowRight /></Button>
          </form>

          <Segmented<Device>
            value={device}
            onChange={setDevice}
            options={[
              { value: 'desktop', label: <Laptop className="size-3.5" aria-label="Desktop" /> },
              { value: 'tablet', label: <Tablet className="size-3.5" aria-label="Tablet" /> },
              { value: 'mobile', label: <Smartphone className="size-3.5" aria-label="Mobile" /> },
            ]}
          />

          <label title="Click to edit" className="flex h-8 shrink-0 cursor-pointer items-center gap-2 rounded-full px-2.5 text-sm text-ink-2 hover:bg-ink/[0.04]">
            <Switch checked={editMode} onCheckedChange={setEditMode} />
            <span className="hidden whitespace-nowrap 2xl:inline">Click to edit</span>
            <span className="whitespace-nowrap 2xl:hidden">Edit</span>
          </label>

          <div className="flex shrink-0 items-center">
            <Button variant="ghost" size="icon-sm" aria-label="Reload page" onClick={() => go()}><RotateCw /></Button>
            <a
              href={src}
              target="_blank"
              rel="noopener noreferrer"
              aria-label="Open in a new tab"
              className="grid size-8 place-items-center rounded-lg text-ink-2 hover:bg-ink/[0.05] hover:text-ink"
            >
              <ExternalLink className="size-4" />
            </a>
          </div>
        </div>

        <div className={cn('relative min-h-0 flex-1 overflow-auto bg-sunken', device !== 'desktop' && 'px-6 py-6')}>
          <div
            className={cn('mx-auto h-full bg-white transition-[width] duration-300', device !== 'desktop' && 'overflow-hidden rounded-2xl border border-line shadow-pop')}
            style={{ width: DEVICE_WIDTH[device], maxWidth: '100%' }}
          >
            <iframe
              key={frameKey}
              ref={frame}
              src={src}
              title="Website preview"
              onLoad={onFrameLoad}
              className="size-full border-0"
              sandbox="allow-scripts allow-same-origin allow-forms allow-popups allow-popups-to-escape-sandbox"
              referrerPolicy="strict-origin-when-cross-origin"
            />
          </div>
          {updating && (
            <div role="status" className="absolute bottom-4 left-1/2 flex -translate-x-1/2 items-center gap-2.5 rounded-full border border-line/10 bg-surface py-2 pl-3 pr-4 text-[13px] text-ink shadow-pop animate-fade-in">
              <CloudUpload className="size-4 text-accent" />
              <span className="font-medium">Updating your website</span>
              <span className="tabular-nums text-ink-3">
                {Math.floor(Math.max(0, now - updating.since) / 60000)}:{String(Math.floor(Math.max(0, now - updating.since) / 1000) % 60).padStart(2, '0')}
              </span>
              <Spinner className="size-3.5 text-ink-3" />
            </div>
          )}
          {connection === 'waiting' && (
            <div className="glass pointer-events-none absolute left-1/2 top-4 flex -translate-x-1/2 items-center gap-2 rounded-full px-3 py-1.5 text-xs text-ink-2 animate-fade-in">
              <Spinner className="size-3" /> Connecting to your site…
            </div>
          )}
        </div>
      </section>

      {/* Editor panel */}
      <aside className="glass hidden w-[340px] shrink-0 xl:w-[400px] flex-col overflow-hidden rounded-2xl md:flex">
        {sel && selType && (selType.kind === 'single' || sel.entryId) ? (
          <EntryEditor
            key={`${sel.typeId}/${sel.entryId}`}
            typeId={sel.typeId}
            entryId={sel.entryId ?? 'new'}
            single={selType.kind === 'single'}
            panel={{
              focusField: sel.field,
              onData,
              onDirty,
              onClose: closeEditor,
              onPublished: (rebuild) => {
                post({ type: 'refresh' });
                if (rebuild === 'requested') void startUpdating();
              },
              onCreated: (id) => { lastDraft.current = null; setSel({ typeId: sel.typeId, entryId: id }); },
              onDeleted: () => { clearDraft(); post({ type: 'refresh' }); setSel({ typeId: sel.typeId }); },
            }}
          />
        ) : sel && selType ? (
          <EntryPicker
            type={selType}
            onPick={(entryId) => setSel({ typeId: selType.id, entryId })}
            onNew={() => setSel({ typeId: selType.id, entryId: 'new' })}
            onBack={() => setSel(null)}
          />
        ) : (
          <Idle
            connection={connection}
            loading={types.isLoading}
            pageTypes={pageTypes.map((id) => typeById.get(id)).filter((t): t is ContentType => !!t)}
            allTypes={types.data ?? []}
            onSelect={(typeId) => select({ typeId })}
            siteId={siteId}
          />
        )}
      </aside>

      <ConfirmDialog
        open={!!pending}
        onOpenChange={(o) => { if (!o) setPending(null); }}
        title="Discard unsaved changes?"
        description="You have edits that haven’t been saved or published. They’ll be lost."
        confirmLabel="Discard"
        danger
        onConfirm={() => { const run = pending; setPending(null); dirty.current = false; run?.(); }}
      />
    </div>
  );
}

function Idle({
  connection, loading, pageTypes, allTypes, onSelect, siteId,
}: {
  connection: Connection;
  loading: boolean;
  pageTypes: ContentType[];
  allTypes: ContentType[];
  onSelect: (typeId: string) => void;
  siteId: string;
}) {
  const others = allTypes.filter((t) => !pageTypes.includes(t));
  return (
    <div className="flex h-full min-h-0 flex-col animate-fade-in">
      <div className="border-b border-line px-5 pb-4 pt-5">
        <div className="mb-3 grid size-9 place-items-center rounded-xl bg-accent-soft text-accent">
          <MousePointerClick className="size-4" />
        </div>
        <h2 className="text-[15px] font-semibold">Edit your live site</h2>
        <p className="mt-1 text-sm leading-relaxed text-ink-2">
          {connection === 'missing'
            ? 'This page isn’t connected to PanelKit, so click-to-edit is off. You can still pick content below — publish, then reload to see it.'
            : 'Click anything outlined on the page to edit it. You’ll see changes as you type; nothing goes live until you publish.'}
        </p>
        {connection === 'missing' && (
          <p className="mt-2 text-xs leading-relaxed text-ink-3">
            {DEVELOPER_TOOLS ? (
              <>Add the embed script from <Link to={`/s/${siteId}/connect`} className="underline underline-offset-2 hover:text-ink">Connect website</Link>. </>
            ) : null}
            If the page stays blank, reload it, or open the admin from your website’s own address.
          </p>
        )}
      </div>
      <div className="min-h-0 flex-1 overflow-y-auto px-3 py-3">
        {loading ? <LoadingRows rows={4} /> : (
          <>
            {pageTypes.length > 0 && <TypeGroup label="On this page" types={pageTypes} onSelect={onSelect} />}
            {others.length > 0 && <TypeGroup label={pageTypes.length ? 'Everything else' : 'All content'} types={others} onSelect={onSelect} />}
          </>
        )}
      </div>
    </div>
  );
}

function TypeGroup({ label, types, onSelect }: { label: string; types: ContentType[]; onSelect: (typeId: string) => void }) {
  return (
    <div className="mb-3">
      <p className="px-2 pb-1.5 pt-1 text-2xs font-medium uppercase tracking-wider text-ink-3">{label}</p>
      {types.map((t) => (
        <button
          key={t.id}
          type="button"
          onClick={() => onSelect(t.id)}
          className="group flex w-full items-center gap-2.5 rounded-lg px-2 py-2 text-left text-sm hover:bg-ink/[0.05]"
        >
          <span className="grid size-7 shrink-0 place-items-center rounded-md border border-line bg-surface text-ink-3">
            {t.kind === 'single' ? <FileText className="size-3.5" /> : <Rows3 className="size-3.5" />}
          </span>
          <span className="min-w-0 flex-1 truncate font-medium">{t.name}</span>
          <ArrowRight className="size-3.5 text-ink-3 opacity-0 transition-opacity group-hover:opacity-100" />
        </button>
      ))}
    </div>
  );
}

function EntryPicker({ type, onPick, onNew, onBack }: { type: ContentType; onPick: (id: string) => void; onNew: () => void; onBack: () => void }) {
  const { siteId } = useSiteContext();
  const entries = useEntries(siteId, type.id);
  return (
    <div className="flex h-full min-h-0 flex-col animate-fade-in">
      <header className="flex items-start gap-2 border-b border-line px-5 pb-3.5 pt-4">
        <div className="min-w-0 flex-1">
          <button type="button" onClick={onBack} className="text-2xs font-medium uppercase tracking-wider text-ink-3 hover:text-ink">
            ← All content
          </button>
          <h2 className="mt-0.5 truncate text-[15px] font-semibold">{type.name}</h2>
        </div>
        <Button size="sm" variant="primary" className="rounded-full" onClick={onNew}><Plus /> New</Button>
      </header>
      <div className="min-h-0 flex-1 overflow-y-auto px-3 py-3">
        {entries.isLoading ? <LoadingRows rows={5} /> : (entries.data?.data ?? []).length === 0 ? (
          <p className="px-2 py-6 text-center text-sm text-ink-3">Nothing here yet.</p>
        ) : (entries.data?.data ?? []).map((e) => (
          <button
            key={e.id}
            type="button"
            onClick={() => onPick(e.id)}
            className="flex w-full items-center gap-3 rounded-lg px-2 py-2.5 text-left hover:bg-ink/[0.05]"
          >
            <span className="min-w-0 flex-1">
              <span className="block truncate text-sm font-medium">{entryTitle(type, e.draft)}</span>
              <span className="text-xs text-ink-3">{timeAgo(e.updatedAt)}</span>
            </span>
            <StatusPill status={entryStatus(e)} compact />
          </button>
        ))}
      </div>
    </div>
  );
}
