import { useQueryClient } from '@tanstack/react-query';
import { Check, FileText, Upload } from 'lucide-react';
import { useRef, useState } from 'react';
import { toast } from 'sonner';
import { errorMessage } from '@/lib/api';
import { qk, useMedia } from '@/lib/queries';
import type { Media } from '@/lib/types';
import { ACCEPTED_UPLOADS, uploadFile } from '@/lib/upload';
import { cn } from '@/lib/utils';
import { Button } from '../ui/button';
import { Dialog, DialogClose, DialogContent } from '../ui/dialog';
import { EmptyState, Skeleton } from '../ui/misc';

export function isImage(m: Pick<Media, 'contentType'>) {
  return m.contentType.startsWith('image/');
}

/** Uploads files one by one with a toast per file; returns what succeeded. */
export function useUploader(siteId: string) {
  const qc = useQueryClient();
  const [busy, setBusy] = useState<{ name: string; progress: number } | null>(null);

  async function upload(files: FileList | File[]): Promise<Media[]> {
    const done: Media[] = [];
    for (const file of Array.from(files)) {
      setBusy({ name: file.name, progress: 0 });
      try {
        done.push(await uploadFile(siteId, file, (p) => setBusy({ name: file.name, progress: p })));
      } catch (err) {
        toast.error(`Couldn’t upload ${file.name}`, { description: errorMessage(err) });
      }
    }
    setBusy(null);
    if (done.length) await qc.invalidateQueries({ queryKey: qk.media(siteId) });
    return done;
  }
  return { upload, busy };
}

export function UploadProgress({ busy }: { busy: { name: string; progress: number } | null }) {
  if (!busy) return null;
  return (
    <div className="flex items-center gap-3 text-xs text-ink-2">
      <span className="truncate">Uploading {busy.name}</span>
      <span className="h-1 w-24 overflow-hidden rounded-full bg-ink/10">
        <span className="block h-full bg-accent transition-[width]" style={{ width: `${Math.round(busy.progress * 100)}%` }} />
      </span>
    </div>
  );
}

export function MediaPicker({
  siteId, open, onOpenChange, multiple, imagesOnly = true, onPick,
}: {
  siteId: string;
  open: boolean;
  onOpenChange: (o: boolean) => void;
  multiple?: boolean;
  imagesOnly?: boolean;
  onPick: (items: Media[]) => void;
}) {
  const media = useMedia(siteId);
  const [selected, setSelected] = useState<string[]>([]);
  const fileRef = useRef<HTMLInputElement>(null);
  const { upload, busy } = useUploader(siteId);

  const items = (media.data ?? []).filter((m) => !imagesOnly || isImage(m));

  function toggle(id: string) {
    setSelected((s) => (s.includes(id) ? s.filter((x) => x !== id) : multiple ? [...s, id] : [id]));
  }

  function confirm(list = selected) {
    const byId = new Map(items.map((m) => [m.id, m]));
    onPick(list.map((id) => byId.get(id)).filter((m): m is Media => !!m));
    setSelected([]);
    onOpenChange(false);
  }

  return (
    <Dialog open={open} onOpenChange={(o) => { if (!o) setSelected([]); onOpenChange(o); }}>
      <DialogContent
        size="xl"
        title={multiple ? 'Choose images' : 'Choose an image'}
        description="Pick from your library or upload something new."
        footer={
          <>
            <div className="mr-auto flex items-center gap-3">
              <input
                ref={fileRef}
                type="file"
                hidden
                multiple={multiple}
                accept={imagesOnly ? 'image/*' : ACCEPTED_UPLOADS}
                onChange={async (e) => {
                  if (!e.target.files?.length) return;
                  const added = await upload(e.target.files);
                  e.target.value = '';
                  if (added.length && !multiple) confirm([added[0]!.id]);
                  else setSelected((s) => [...s, ...added.map((a) => a.id)]);
                }}
              />
              <Button variant="secondary" onClick={() => fileRef.current?.click()} disabled={!!busy}>
                <Upload /> Upload
              </Button>
              <UploadProgress busy={busy} />
            </div>
            <DialogClose asChild><Button variant="ghost">Cancel</Button></DialogClose>
            <Button variant="primary" disabled={!selected.length} onClick={() => confirm()}>
              {multiple && selected.length > 1 ? `Add ${selected.length} images` : 'Use image'}
            </Button>
          </>
        }
      >
        {media.isLoading ? (
          <div className="grid grid-cols-3 gap-3 sm:grid-cols-5">
            {Array.from({ length: 10 }).map((_, i) => <Skeleton key={i} className="aspect-square" />)}
          </div>
        ) : !items.length ? (
          <EmptyState title="Your library is empty" description="Upload an image to get started." />
        ) : (
          <div className="grid grid-cols-3 gap-3 sm:grid-cols-5">
            {items.map((m) => {
              const idx = selected.indexOf(m.id);
              return (
                <button
                  key={m.id}
                  type="button"
                  onClick={() => toggle(m.id)}
                  onDoubleClick={() => confirm([m.id])}
                  className={cn(
                    'group relative aspect-square overflow-hidden rounded-lg bg-sunken shadow-card outline-none transition-shadow',
                    idx >= 0 && 'shadow-[0_0_0_2px_hsl(var(--accent))]',
                  )}
                  title={m.name}
                >
                  {isImage(m) ? (
                    <img src={m.url} alt={m.alt} loading="lazy" className="size-full object-cover transition-transform duration-300 group-hover:scale-[1.03]" />
                  ) : (
                    <span className="grid size-full place-items-center text-ink-3"><FileText className="size-6" /></span>
                  )}
                  {idx >= 0 && (
                    <span className="absolute right-1.5 top-1.5 grid size-5 place-items-center rounded-full bg-accent text-2xs font-semibold text-accent-ink">
                      {multiple ? idx + 1 : <Check className="size-3" />}
                    </span>
                  )}
                </button>
              );
            })}
          </div>
        )}
      </DialogContent>
    </Dialog>
  );
}
