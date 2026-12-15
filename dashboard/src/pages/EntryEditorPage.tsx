import { useMutation, useQueryClient } from '@tanstack/react-query';
import { ChevronRight, History, MoreHorizontal, RotateCcw, Trash2, Undo2, X } from 'lucide-react';
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { Link, useBlocker, useNavigate, useParams } from 'react-router-dom';
import { toast } from 'sonner';
import { FieldInput, type Errors } from '@/components/fields/FieldInput';
import { useSiteContext } from '@/components/SiteLayout';
import { Button } from '@/components/ui/button';
import { ConfirmDialog, Dialog, DialogContent } from '@/components/ui/dialog';
import { Menu, MenuContent, MenuItem, MenuSeparator, MenuTrigger } from '@/components/ui/menu';
import { ErrorState, Skeleton, StatusPill } from '@/components/ui/misc';
import { api, ApiError, errorMessage } from '@/lib/api';
import { qk, useEntry, useType, useVersions } from '@/lib/queries';
import type { ContentType, Entry, EntryData } from '@/lib/types';
import { cn, entryStatus, entryTitle, fullDate, modKey, timeAgo } from '@/lib/utils';

export function EntryEditorPage() {
  const { typeId = '', entryId = '' } = useParams();
  return <EntryEditor key={`${typeId}/${entryId}`} typeId={typeId} entryId={entryId} />;
}

/** Hooks used when the editor is embedded beside the live site preview instead of on its own page. */
export interface PanelOptions {
  /** Field to scroll to and focus when opened (from a click on the site). */
  focusField?: string;
  /** Every change to the form, for streaming into the preview. */
  onData?: (data: EntryData, entryId: string) => void;
  onDirty?: (dirty: boolean) => void;
  onCreated?: (entryId: string) => void;
  onDeleted?: () => void;
  onPublished?: (rebuild?: 'requested' | 'failed') => void;
  onClose: () => void;
}

/**
 * Editor for one entry. `entryId === 'new'` creates on first save.
 * For single pages, `entryId === typeId` and a missing entry is treated as new.
 */
export function EntryEditor({ typeId, entryId, single, panel }: { typeId: string; entryId: string; single?: boolean; panel?: PanelOptions }) {
  const { siteId } = useSiteContext();
  const type = useType(siteId, typeId);
  const isNew = entryId === 'new';
  const entryQ = useEntry(siteId, isNew ? undefined : entryId);
  const missingSingle = single && entryQ.error instanceof ApiError && entryQ.error.status === 404;

  if (type.isError) return <ErrorState message={errorMessage(type.error)} onRetry={() => void type.refetch()} />;
  if (entryQ.isError && !missingSingle) return <ErrorState message={errorMessage(entryQ.error)} onRetry={() => void entryQ.refetch()} />;
  if (!type.data || (!isNew && entryQ.isLoading)) {
    return (
      <div className={cn('space-y-4', panel ? 'p-5' : 'max-w-[760px]')}>
        <Skeleton className="h-4 w-32" />
        <Skeleton className="h-8 w-72" />
        <Skeleton className="mt-6 h-64" />
      </div>
    );
  }
  return <EditorForm type={type.data} initial={missingSingle ? null : entryQ.data ?? null} single={!!single} panel={panel} />;
}

function EditorForm({ type, initial, single, panel }: { type: ContentType; initial: Entry | null; single: boolean; panel?: PanelOptions }) {
  const { siteId } = useSiteContext();
  const qc = useQueryClient();
  const navigate = useNavigate();
  const [entry, setEntry] = useState<Entry | null>(initial);
  const [data, setData] = useState<EntryData>(initial?.draft ?? {});
  const [baseline, setBaseline] = useState(() => JSON.stringify(initial?.draft ?? {}));
  const [errors, setErrors] = useState<Errors>({});
  const [historyOpen, setHistoryOpen] = useState(false);
  const [confirmDelete, setConfirmDelete] = useState(false);
  /** Set right before programmatic navigation we intend (after create/delete) so the leave-guard stays quiet. */
  const allowNav = useRef(false);
  const go = (to: string) => { allowNav.current = true; navigate(to, { replace: true }); };

  const dirty = JSON.stringify(data) !== baseline;
  const base = `/s/${siteId}/c/${type.id}`;
  const title = entryTitle(type, data);

  const accept = useCallback((e: Entry) => {
    setEntry(e);
    setData(e.draft);
    setBaseline(JSON.stringify(e.draft));
    setErrors({});
    qc.setQueryData(qk.entry(siteId, e.id), e);
    void qc.invalidateQueries({ queryKey: qk.entries(siteId, type.id) });
    void qc.invalidateQueries({ queryKey: qk.types(siteId) });
    void qc.invalidateQueries({ queryKey: qk.activity(siteId) });
  }, [qc, siteId, type.id]);

  function onApiError(err: unknown) {
    if (err instanceof ApiError && err.fields) setErrors(err.fields);
    if (err instanceof ApiError && err.status === 409) {
      toast.error('Someone else changed this', {
        description: err.message,
        action: { label: 'Reload', onClick: () => location.reload() },
      });
      return;
    }
    toast.error(errorMessage(err));
  }

  async function ensureCreated(): Promise<Entry> {
    if (entry) return entry;
    const res = await api.post<{ data: Entry }>(`/sites/${siteId}/types/${type.id}/entries`, { data });
    return res.data;
  }

  const save = useMutation({
    mutationFn: async () => {
      if (!entry) return ensureCreated();
      const res = await api.patch<{ data: Entry }>(`/sites/${siteId}/entries/${entry.id}`, { data, expectedUpdatedAt: entry.updatedAt });
      return res.data;
    },
    onSuccess: (e) => {
      const wasNew = !entry;
      accept(e);
      toast.success('Draft saved', { description: 'Publish when you’re ready for it to go live.' });
      if (wasNew && !single) {
        if (panel) panel.onCreated?.(e.id);
        else go(`${base}/${e.id}`);
      }
    },
    onError: onApiError,
  });

  const publish = useMutation({
    mutationFn: async () => {
      const created = await ensureCreated();
      const res = await api.post<{ data: Entry; rebuild?: 'requested' | 'failed' }>(`/sites/${siteId}/entries/${created.id}/publish`, {
        data, expectedUpdatedAt: created.updatedAt,
      });
      return { e: res.data, wasNew: !entry, rebuild: res.rebuild };
    },
    onSuccess: ({ e, wasNew, rebuild }) => {
      accept(e);
      if (rebuild === 'requested') toast.success('Published', { description: 'Your website is updating — changes go live in about a minute.' });
      else if (rebuild === 'failed') toast.warning('Published — website update not started', { description: 'Your change is saved. Use “Update website now” in Settings to push it live.' });
      else toast.success('Published', { description: 'Your website will show it within a few seconds.' });
      panel?.onPublished?.(rebuild);
      if (wasNew && !single) {
        if (panel) panel.onCreated?.(e.id);
        else go(`${base}/${e.id}`);
      }
    },
    onError: onApiError,
  });

  const unpublish = useMutation({
    mutationFn: () => api.post<{ data: Entry }>(`/sites/${siteId}/entries/${entry!.id}/unpublish`).then((r) => r.data),
    onSuccess: (e) => { accept(e); toast.success('Unpublished — it’s no longer on your website'); },
    onError: onApiError,
  });

  const remove = useMutation({
    mutationFn: () => api.del(`/sites/${siteId}/entries/${entry!.id}`),
    onSuccess: async () => {
      await qc.invalidateQueries({ queryKey: qk.entries(siteId, type.id) });
      void qc.invalidateQueries({ queryKey: qk.types(siteId) });
      toast.success('Deleted');
      if (panel) panel.onDeleted?.();
      else go(base);
    },
    onError: onApiError,
  });

  const busy = save.isPending || publish.isPending;

  // Cmd/Ctrl+S saves a draft.
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === 's') {
        e.preventDefault();
        if (dirty && !busy) save.mutate();
      }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [dirty, busy, save]);

  // Warn before losing unsaved work.
  useEffect(() => {
    if (!dirty) return;
    const onUnload = (e: BeforeUnloadEvent) => { e.preventDefault(); };
    window.addEventListener('beforeunload', onUnload);
    return () => window.removeEventListener('beforeunload', onUnload);
  }, [dirty]);
  const blocker = useBlocker(({ currentLocation, nextLocation }) =>
    !allowNav.current && dirty && currentLocation.pathname !== nextLocation.pathname);

  // Live preview hooks: stream edits, report dirty state, jump to the clicked field.
  const entryKey = entry?.id ?? (single ? type.id : 'new');
  const onData = panel?.onData;
  useEffect(() => { onData?.(data, entryKey); }, [data, entryKey, onData]);
  const onDirty = panel?.onDirty;
  useEffect(() => { onDirty?.(dirty); }, [dirty, onDirty]);
  const fieldsRef = useRef<HTMLDivElement>(null);
  const focusField = panel?.focusField;
  useEffect(() => {
    if (!focusField) return;
    const el = fieldsRef.current?.querySelector<HTMLElement>(`[data-field-key="${CSS.escape(focusField)}"]`);
    if (!el) return;
    el.scrollIntoView({ block: 'center', behavior: 'smooth' });
    el.querySelector<HTMLElement>('input, textarea, select, [contenteditable="true"]')?.focus({ preventScroll: true });
    el.classList.add('pk-flash');
    const t = setTimeout(() => el.classList.remove('pk-flash'), 1200);
    return () => clearTimeout(t);
  }, [focusField]);

  const status = entry ? entryStatus(entry) : 'draft';
  const statusLine = dirty
    ? 'Unsaved changes'
    : entry
      ? `${entry.isPublished && !entry.hasUnpublishedChanges ? 'Published' : 'Saved'} ${timeAgo(entry.updatedAt)} by ${entry.updatedBy.split('@')[0]}`
      : 'Not saved yet';
  const heading = single ? type.name : isNewTitle(entry, title);

  const headerActions = entry && (
    <>
      <Button variant="ghost" size={panel ? 'icon-sm' : 'md'} aria-label="History" onClick={() => setHistoryOpen(true)}>
        <History />{!panel && ' History'}
      </Button>
      <Menu>
        <MenuTrigger asChild>
          <Button variant="ghost" size={panel ? 'icon-sm' : 'icon'} aria-label="More actions"><MoreHorizontal /></Button>
        </MenuTrigger>
        <MenuContent align="end">
          {entry.isPublished && <MenuItem icon={<Undo2 />} onSelect={() => unpublish.mutate()}>Unpublish</MenuItem>}
          {dirty && <MenuItem icon={<RotateCcw />} onSelect={() => { setData(JSON.parse(baseline)); setErrors({}); }}>Discard changes</MenuItem>}
          {!single && (
            <>
              {(entry.isPublished || dirty) && <MenuSeparator />}
              <MenuItem danger icon={<Trash2 />} onSelect={() => setConfirmDelete(true)}>Delete</MenuItem>
            </>
          )}
        </MenuContent>
      </Menu>
    </>
  );

  const fields = (
    <div ref={fieldsRef} className={panel ? 'space-y-5' : 'card max-w-[760px] space-y-6 p-5 sm:p-6'}>
      {type.fields.map((f) => (
        <div key={f.key} data-field-key={f.key} className="-m-2 rounded-lg p-2 transition-colors duration-700 [&.pk-flash]:bg-accent-soft [&.pk-flash]:duration-150">
          <FieldInput
            field={f}
            siteId={siteId}
            errors={errors}
            path={f.key}
            value={data[f.key]}
            onChange={(v) => {
              setData((d) => ({ ...d, [f.key]: v }));
              // Clear this field's errors, including those on nested items.
              setErrors((errs) => {
                const own = (k: string) => k === f.key || k.startsWith(`${f.key}.`);
                return Object.keys(errs).some(own) ? Object.fromEntries(Object.entries(errs).filter(([k]) => !own(k))) : errs;
              });
            }}
          />
        </div>
      ))}
    </div>
  );

  const saveButton = (
    <Button variant="secondary" size={panel ? 'sm' : 'md'} className="rounded-full" onClick={() => save.mutate()} loading={save.isPending} disabled={!dirty || busy}>
      Save draft
    </Button>
  );
  const publishButton = (
    <Button
      variant="accent"
      size={panel ? 'sm' : 'md'}
      className="rounded-full"
      onClick={() => publish.mutate()}
      loading={publish.isPending}
      disabled={busy || (!dirty && !!entry && entry.isPublished && !entry.hasUnpublishedChanges)}
    >
      Publish
    </Button>
  );

  const dialogs = (
    <>
      {entry && (
        <HistoryDialog
          open={historyOpen}
          onOpenChange={setHistoryOpen}
          siteId={siteId}
          entryId={entry.id}
          type={type}
          onRestored={(e) => { accept(e); toast.success('Restored into your draft', { description: 'Publish to make it live again.' }); }}
        />
      )}

      <ConfirmDialog
        open={confirmDelete}
        onOpenChange={setConfirmDelete}
        danger
        title={`Delete “${title}”?`}
        description="It will be removed from your website immediately. This can’t be undone."
        confirmLabel="Delete"
        loading={remove.isPending}
        onConfirm={() => remove.mutate()}
      />

      <ConfirmDialog
        open={blocker.state === 'blocked'}
        onOpenChange={(o) => { if (!o) blocker.reset?.(); }}
        title="Leave without saving?"
        description="You have changes that haven’t been saved. They’ll be lost if you leave."
        confirmLabel="Leave"
        danger
        onConfirm={() => blocker.proceed?.()}
      />
    </>
  );

  if (panel) {
    return (
      <div className="flex h-full min-h-0 flex-col animate-fade-in">
        <header className="flex items-start gap-2 border-b border-line px-5 pb-3.5 pt-4">
          <div className="min-w-0 flex-1">
            <p className="text-2xs font-medium uppercase tracking-wider text-ink-3">{single ? 'Page' : type.name}</p>
            <h2 className="mt-0.5 truncate text-[15px] font-semibold">{heading}</h2>
          </div>
          <div className="-mr-1.5 flex items-center">
            {headerActions}
            <Button variant="ghost" size="icon-sm" aria-label="Close editor" onClick={panel.onClose}><X /></Button>
          </div>
        </header>
        <div className="min-h-0 flex-1 overflow-y-auto px-5 py-5">{fields}</div>
        <footer className="flex items-center gap-2 border-t border-line px-4 py-3">
          <StatusPill status={dirty && entry?.isPublished ? 'changed' : status} compact />
          <span className={cn('min-w-0 flex-1 truncate text-xs', dirty ? 'text-ink' : 'text-ink-2')} title={entry ? fullDate(entry.updatedAt) : undefined}>
            {statusLine}
          </span>
          {saveButton}
          {publishButton}
        </footer>
        {dialogs}
      </div>
    );
  }

  return (
    <div className="animate-fade-in">
      <header className="mb-7 flex flex-wrap items-end justify-between gap-4">
        <div className="min-w-0">
          {!single && (
            <nav className="mb-1 flex items-center gap-1 text-xs text-ink-3">
              <Link to={base} className="hover:text-ink">{type.name}</Link>
              <ChevronRight className="size-3" />
            </nav>
          )}
          <h1 className="truncate text-2xl font-semibold">{heading}</h1>
          {single && type.description && <p className="mt-1 text-sm text-ink-2">{type.description}</p>}
        </div>
        <div className="flex items-center gap-1.5">{headerActions}</div>
      </header>

      {fields}

      {/* Floating glass action bar */}
      <div className="pointer-events-none fixed inset-x-0 bottom-4 z-20 flex justify-center px-4 lg:pl-[268px]">
        <div className="glass pointer-events-auto flex w-full max-w-[620px] items-center gap-3 rounded-full py-1.5 pl-4 pr-1.5 animate-rise">
          <StatusPill status={dirty && entry?.isPublished ? 'changed' : status} compact />
          <span className={cn('min-w-0 flex-1 truncate text-sm', dirty ? 'text-ink' : 'text-ink-2')} title={entry ? fullDate(entry.updatedAt) : undefined}>
            {statusLine}
          </span>
          <span className="hidden text-2xs text-ink-3 sm:inline"><span className="kbd">{modKey} S</span></span>
          {saveButton}
          {publishButton}
        </div>
      </div>

      {dialogs}
    </div>
  );
}

function isNewTitle(entry: Entry | null, title: string) {
  return !entry && title === 'Untitled' ? 'New item' : title;
}

function HistoryDialog({
  open, onOpenChange, siteId, entryId, type, onRestored,
}: {
  open: boolean;
  onOpenChange: (o: boolean) => void;
  siteId: string;
  entryId: string;
  type: ContentType;
  onRestored: (e: Entry) => void;
}) {
  const versions = useVersions(siteId, entryId, open);
  const restore = useMutation({
    mutationFn: (vid: string) => api.post<{ data: Entry }>(`/sites/${siteId}/entries/${entryId}/versions/${vid}/restore`).then((r) => r.data),
    onSuccess: (e) => { onRestored(e); onOpenChange(false); },
    onError: (err) => toast.error(errorMessage(err)),
  });
  const rows = useMemo(() => versions.data ?? [], [versions.data]);

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent title="Publish history" description="Every time this was published. Restoring copies a version into your draft." size="md">
        {versions.isLoading ? (
          <Skeleton className="h-24" />
        ) : !rows.length ? (
          <p className="py-6 text-center text-sm text-ink-3">This hasn’t been published yet.</p>
        ) : (
          <ol className="relative space-y-1 before:absolute before:bottom-3 before:left-[7px] before:top-3 before:w-px before:bg-line/10">
            {rows.map((v, i) => (
              <li key={v.id} className="relative flex items-center gap-3 rounded-lg py-2 pl-6 pr-1 hover:bg-ink/[0.03]">
                <span className={cn('absolute left-[3px] size-[9px] rounded-full ring-2 ring-surface', i === 0 ? 'bg-ok' : 'bg-ink/25')} />
                <span className="min-w-0 flex-1">
                  <span className="block truncate text-sm font-medium">{entryTitle(type, v.data)}</span>
                  <span className="block text-xs text-ink-3">
                    {fullDate(v.publishedAt)} · {v.publishedBy.split('@')[0]}{i === 0 && ' · live now'}
                  </span>
                </span>
                {i > 0 && (
                  <Button size="sm" variant="ghost" loading={restore.isPending && restore.variables === v.id} onClick={() => restore.mutate(v.id)}>
                    Restore
                  </Button>
                )}
              </li>
            ))}
          </ol>
        )}
      </DialogContent>
    </Dialog>
  );
}
