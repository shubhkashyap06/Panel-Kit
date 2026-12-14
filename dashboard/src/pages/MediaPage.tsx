import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { ExternalLink, FileText, ImageIcon, Trash2, Upload } from 'lucide-react';
import { useEffect, useRef, useState, type DragEvent } from 'react';
import { toast } from 'sonner';
import { isImage, UploadProgress, useUploader } from '@/components/fields/MediaPicker';
import { useSiteContext } from '@/components/SiteLayout';
import { Button } from '@/components/ui/button';
import { ConfirmDialog, Dialog, DialogContent } from '@/components/ui/dialog';
import { FormField, Input } from '@/components/ui/input';
import { CopyButton, EmptyState, ErrorState, PageHeader, Skeleton } from '@/components/ui/misc';
import { api, errorMessage } from '@/lib/api';
import { qk, useMedia } from '@/lib/queries';
import type { Media } from '@/lib/types';
import { ACCEPTED_UPLOADS } from '@/lib/upload';
import { cn, formatBytes, fullDate } from '@/lib/utils';

/** Storage used by all websites against the free-tier cap. Refreshes with the media list. */
function StorageMeter({ siteId }: { siteId: string }) {
  const q = useQuery({
    queryKey: [...qk.media(siteId), 'storage'],
    queryFn: () => api.get<{ data: { used: number; limit: number } }>(`/sites/${siteId}/storage`).then((r) => r.data),
  });
  if (!q.data) return null;
  const pct = Math.min(100, (q.data.used / q.data.limit) * 100);
  return (
    <div className="mb-4 flex items-center gap-3 text-xs text-ink-2" title="Shared by all websites in this PanelKit">
      <div className="h-1.5 w-40 overflow-hidden rounded-full bg-ink/[0.08]" role="meter" aria-valuenow={Math.round(pct)} aria-valuemin={0} aria-valuemax={100} aria-label="Storage used">
        <div className={cn('h-full rounded-full', pct > 90 ? 'bg-danger' : pct > 75 ? 'bg-warn' : 'bg-accent')} style={{ width: `${pct}%` }} />
      </div>
      <span>{formatBytes(q.data.used)} of {formatBytes(q.data.limit)} free storage used</span>
    </div>
  );
}

function MediaDetail({ media, onClose }: { media: Media | null; onClose: () => void }) {
  const { siteId } = useSiteContext();
  const qc = useQueryClient();
  const [alt, setAlt] = useState('');
  const [confirm, setConfirm] = useState(false);
  useEffect(() => setAlt(media?.alt ?? ''), [media]);

  const saveAlt = useMutation({
    mutationFn: () => api.patch(`/sites/${siteId}/media/${media!.id}`, { alt }),
    onSuccess: () => { toast.success('Description saved'); void qc.invalidateQueries({ queryKey: qk.media(siteId) }); },
    onError: (e) => toast.error(errorMessage(e)),
  });
  const remove = useMutation({
    mutationFn: () => api.del(`/sites/${siteId}/media/${media!.id}`),
    onSuccess: () => {
      toast.success('File deleted');
      setConfirm(false);
      onClose();
      void qc.invalidateQueries({ queryKey: qk.media(siteId) });
    },
    onError: (e) => toast.error(errorMessage(e)),
  });

  return (
    <Dialog open={!!media} onOpenChange={(o) => !o && onClose()}>
      {media && (
        <DialogContent title={media.name} size="lg">
          <div className="grid gap-5 sm:grid-cols-[1.3fr_1fr]">
            <div className="grid aspect-[4/3] place-items-center overflow-hidden rounded-lg bg-sunken">
              {isImage(media) ? <img src={media.url} alt={media.alt} className="max-h-full max-w-full object-contain" /> : <FileText className="size-10 text-ink-3" />}
            </div>
            <div className="space-y-4">
              <dl className="space-y-1.5 text-sm">
                <div className="flex justify-between gap-3"><dt className="text-ink-3">Size</dt><dd className="num">{formatBytes(media.size)}</dd></div>
                <div className="flex justify-between gap-3"><dt className="text-ink-3">Type</dt><dd>{media.contentType.split('/')[1]?.toUpperCase()}</dd></div>
                <div className="flex justify-between gap-3"><dt className="text-ink-3">Uploaded</dt><dd className="text-right">{fullDate(media.createdAt)}</dd></div>
                <div className="flex justify-between gap-3"><dt className="text-ink-3">By</dt><dd className="truncate">{media.createdBy}</dd></div>
              </dl>
              {isImage(media) && (
                <FormField label="Description" help="Read aloud by screen readers and used by search engines.">
                  {(id) => (
                    <div className="flex gap-2">
                      <Input id={id} value={alt} onChange={(e) => setAlt(e.target.value)} maxLength={300} />
                      <Button onClick={() => saveAlt.mutate()} loading={saveAlt.isPending} disabled={alt === media.alt}>Save</Button>
                    </div>
                  )}
                </FormField>
              )}
              <div className="flex flex-wrap gap-1">
                <CopyButton text={media.url} label="Copy link" />
                <a href={media.url} target="_blank" rel="noreferrer" className="inline-flex h-7 items-center gap-1.5 rounded-md px-2 text-xs font-medium text-ink-2 hover:bg-ink/[0.06] hover:text-ink">
                  <ExternalLink className="size-3.5" /> Open
                </a>
                <Button size="sm" variant="danger-ghost" className="ml-auto" onClick={() => setConfirm(true)}><Trash2 /> Delete</Button>
              </div>
            </div>
          </div>
          <ConfirmDialog
            open={confirm}
            onOpenChange={setConfirm}
            danger
            title="Delete this file?"
            description="Any page still using it will show a broken image. This can’t be undone."
            confirmLabel="Delete file"
            loading={remove.isPending}
            onConfirm={() => remove.mutate()}
          />
        </DialogContent>
      )}
    </Dialog>
  );
}

export function MediaPage() {
  const { siteId } = useSiteContext();
  const media = useMedia(siteId);
  const fileRef = useRef<HTMLInputElement>(null);
  const { upload, busy } = useUploader(siteId);
  const [over, setOver] = useState(false);
  const [selected, setSelected] = useState<Media | null>(null);
  const [filter, setFilter] = useState<'all' | 'images' | 'docs'>('all');

  const items = (media.data ?? []).filter((m) => filter === 'all' || (filter === 'images' ? isImage(m) : !isImage(m)));

  const onDrop = async (e: DragEvent) => {
    e.preventDefault();
    setOver(false);
    if (e.dataTransfer.files.length) await upload(e.dataTransfer.files);
  };

  return (
    <div
      className="animate-fade-in"
      onDragOver={(e) => { e.preventDefault(); setOver(true); }}
      onDragLeave={(e) => { if (e.currentTarget === e.target) setOver(false); }}
      onDrop={onDrop}
    >
      <PageHeader
        title="Media"
        description="Images and documents used across your website. Drop files anywhere on this page to upload."
        actions={
          <>
            <UploadProgress busy={busy} />
            <input
              ref={fileRef}
              type="file"
              hidden
              multiple
              accept={ACCEPTED_UPLOADS}
              onChange={async (e) => { if (e.target.files?.length) await upload(e.target.files); e.target.value = ''; }}
            />
            <Button variant="primary" onClick={() => fileRef.current?.click()} disabled={!!busy}><Upload /> Upload</Button>
          </>
        }
      />

      <StorageMeter siteId={siteId} />

      <div className="mb-4 flex gap-1">
        {(['all', 'images', 'docs'] as const).map((f) => (
          <button
            key={f}
            onClick={() => setFilter(f)}
            className={cn('h-7 rounded-full px-3 text-xs font-medium transition-colors', filter === f ? 'bg-ink text-bg' : 'text-ink-2 hover:bg-ink/[0.06]')}
          >
            {f === 'all' ? 'All' : f === 'images' ? 'Images' : 'Documents'}
          </button>
        ))}
      </div>

      <div className={cn('rounded-xl transition-shadow', over && 'shadow-[0_0_0_2px_hsl(var(--accent)),0_0_0_8px_hsl(var(--accent)/0.1)]')}>
        {media.isLoading ? (
          <div className="grid grid-cols-2 gap-3 sm:grid-cols-4 lg:grid-cols-5">
            {Array.from({ length: 10 }).map((_, i) => <Skeleton key={i} className="aspect-square" />)}
          </div>
        ) : media.isError ? (
          <ErrorState message={errorMessage(media.error)} onRetry={() => void media.refetch()} />
        ) : !items.length ? (
          <EmptyState
            icon={<ImageIcon />}
            title={filter === 'all' ? 'No files yet' : 'Nothing here'}
            description="Upload JPG, PNG, WebP, GIF, AVIF or PDF files. Or drag them onto this page."
            action={<Button variant="primary" onClick={() => fileRef.current?.click()}><Upload /> Upload files</Button>}
          />
        ) : (
          <div className="grid grid-cols-2 gap-3 sm:grid-cols-4 lg:grid-cols-5">
            {items.map((m) => (
              <button
                key={m.id}
                onClick={() => setSelected(m)}
                className="group overflow-hidden rounded-lg bg-surface text-left shadow-card transition-shadow hover:shadow-pop"
              >
                <div className="aspect-square overflow-hidden bg-sunken">
                  {isImage(m) ? (
                    <img src={m.url} alt={m.alt} loading="lazy" className="size-full object-cover transition-transform duration-300 group-hover:scale-[1.03]" />
                  ) : (
                    <div className="grid size-full place-items-center text-ink-3"><FileText className="size-8" /></div>
                  )}
                </div>
                <div className="px-2.5 py-2">
                  <div className="truncate text-xs font-medium">{m.name}</div>
                  <div className="num text-2xs text-ink-3">{formatBytes(m.size)}</div>
                </div>
              </button>
            ))}
          </div>
        )}
      </div>

      <MediaDetail media={selected} onClose={() => setSelected(null)} />
    </div>
  );
}
