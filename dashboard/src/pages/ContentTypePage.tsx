import {
  DndContext, KeyboardSensor, PointerSensor, closestCenter, useSensor, useSensors, type DragEndEvent,
} from '@dnd-kit/core';
import { SortableContext, arrayMove, sortableKeyboardCoordinates, useSortable, verticalListSortingStrategy } from '@dnd-kit/sortable';
import { CSS } from '@dnd-kit/utilities';
import { useMutation, useQueryClient } from '@tanstack/react-query';
import { GripVertical, ImageIcon, Plus, Rows3, Search } from 'lucide-react';
import { useEffect, useMemo, useState } from 'react';
import { Link, useParams } from 'react-router-dom';
import { toast } from 'sonner';
import { useSiteContext } from '@/components/SiteLayout';
import { ButtonLink } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { EmptyState, ErrorState, LoadingRows, PageHeader, StatusPill } from '@/components/ui/misc';
import { api, errorMessage } from '@/lib/api';
import { qk, useEntries, useType } from '@/lib/queries';
import type { ContentType, Entry } from '@/lib/types';
import { cn, entryStatus, entryTitle, fullDate, timeAgo } from '@/lib/utils';
import { EntryEditor } from './EntryEditorPage';

export function ContentTypePage() {
  const { typeId = '' } = useParams();
  const { siteId } = useSiteContext();
  const type = useType(siteId, typeId);

  if (type.isError) return <ErrorState message={errorMessage(type.error)} onRetry={() => void type.refetch()} />;
  if (!type.data) return <LoadingRows />;
  if (type.data.kind === 'single') return <EntryEditor key={typeId} typeId={typeId} entryId={typeId} single />;
  return <CollectionList type={type.data} />;
}

function Row({ entry, type, href, sortable }: { entry: Entry; type: ContentType; href: string; sortable: boolean }) {
  const { attributes, listeners, setNodeRef, transform, transition, isDragging } = useSortable({ id: entry.id, disabled: !sortable });
  const data = entry.draft;
  const thumb = type.fields.find((f) => f.type === 'image');
  const img = thumb ? (data[thumb.key] as { url?: string } | null)?.url : undefined;

  return (
    <li
      ref={setNodeRef}
      style={{ transform: CSS.Transform.toString(transform), transition }}
      className={cn('group relative flex items-center bg-surface', isDragging && 'z-10 rounded-lg shadow-pop')}
    >
      {sortable && (
        <button
          className="ml-1.5 grid h-8 w-5 cursor-grab touch-none place-items-center rounded text-ink-3/60 opacity-0 transition-opacity hover:text-ink group-hover:opacity-100 focus-visible:opacity-100 active:cursor-grabbing"
          aria-label="Drag to reorder"
          {...attributes}
          {...listeners}
        >
          <GripVertical className="size-4" />
        </button>
      )}
      <Link to={href} className={cn('flex min-w-0 flex-1 items-center gap-3.5 py-3 pr-4', sortable ? 'pl-1.5' : 'pl-4')}>
        {thumb && (
          <span className="grid size-9 shrink-0 place-items-center overflow-hidden rounded-md border border-line bg-sunken text-ink-3">
            {img ? <img src={img} alt="" className="size-full object-cover" loading="lazy" /> : <ImageIcon className="size-3.5 opacity-60" />}
          </span>
        )}
        <span className="min-w-0 flex-1 truncate font-medium">{entryTitle(type, data)}</span>
        <span className="hidden w-44 sm:block"><StatusPill status={entryStatus(entry)} /></span>
        <span className="num hidden w-28 text-right text-xs text-ink-3 md:block" title={fullDate(entry.updatedAt)}>
          {timeAgo(entry.updatedAt)}
        </span>
      </Link>
    </li>
  );
}

function CollectionList({ type }: { type: ContentType }) {
  const { siteId } = useSiteContext();
  const qc = useQueryClient();
  const entries = useEntries(siteId, type.id);
  const [q, setQ] = useState('');
  const [order, setOrder] = useState<Entry[]>([]);
  const base = `/s/${siteId}/c/${type.id}`;

  useEffect(() => { if (entries.data) setOrder(entries.data.data); }, [entries.data]);

  const filtered = useMemo(() => {
    const term = q.trim().toLowerCase();
    if (!term) return order;
    return order.filter((e) => JSON.stringify(e.draft).toLowerCase().includes(term));
  }, [order, q]);

  const reorder = useMutation({
    mutationFn: (ids: string[]) => api.post(`/sites/${siteId}/types/${type.id}/reorder`, { ids }),
    onSuccess: () => {
      toast.success('Order saved', { description: 'Your website will use the new order.' });
      void qc.invalidateQueries({ queryKey: qk.entries(siteId, type.id) });
    },
    onError: (err) => {
      toast.error(errorMessage(err));
      if (entries.data) setOrder(entries.data.data);
    },
  });

  const sensors = useSensors(
    useSensor(PointerSensor, { activationConstraint: { distance: 4 } }),
    useSensor(KeyboardSensor, { coordinateGetter: sortableKeyboardCoordinates }),
  );

  function onDragEnd(e: DragEndEvent) {
    if (!e.over || e.active.id === e.over.id) return;
    const from = order.findIndex((x) => x.id === e.active.id);
    const to = order.findIndex((x) => x.id === e.over!.id);
    const next = arrayMove(order, from, to);
    setOrder(next);
    reorder.mutate(next.map((x) => x.id));
  }

  // "Events" → "event", "Notices" → "notice"; uncountable names (News, Faculty, Gallery) → "entry".
  const singular = /(ies)$/i.test(type.name) ? type.name.replace(/ies$/i, 'y')
    : /[^su]s$/i.test(type.name) && !/news$/i.test(type.name) ? type.name.replace(/s$/i, '')
    : 'entry';
  const sortable = !q.trim();

  return (
    <div className="animate-fade-in">
      <PageHeader
        eyebrow="Collection"
        title={type.name}
        description={type.description}
        actions={<ButtonLink to={`${base}/new`} variant="primary"><Plus /> New {singular.toLowerCase()}</ButtonLink>}
      />

      {entries.isLoading ? (
        <LoadingRows />
      ) : entries.isError ? (
        <ErrorState message={errorMessage(entries.error)} onRetry={() => void entries.refetch()} />
      ) : !order.length ? (
        <EmptyState
          icon={<Rows3 />}
          title={`No ${type.name.toLowerCase()} yet`}
          description="Add the first one. It stays a private draft until you publish it."
          action={<ButtonLink to={`${base}/new`} variant="primary"><Plus /> New {singular.toLowerCase()}</ButtonLink>}
        />
      ) : (
        <>
          <div className="mb-3 flex items-center gap-3">
            <div className="relative w-full max-w-xs">
              <Search className="pointer-events-none absolute left-2.5 top-1/2 size-3.5 -translate-y-1/2 text-ink-3" />
              <Input value={q} onChange={(e) => setQ(e.target.value)} placeholder={`Search ${type.name.toLowerCase()}`} className="pl-8" />
            </div>
            <span className="num ml-auto text-xs text-ink-3">
              {filtered.length} of {order.length}{sortable && order.length > 1 && ' · drag to reorder'}
            </span>
          </div>
          <DndContext sensors={sensors} collisionDetection={closestCenter} onDragEnd={onDragEnd}>
            <SortableContext items={filtered.map((e) => e.id)} strategy={verticalListSortingStrategy}>
              <ul className="card divide-y divide-line/[0.06] overflow-hidden">
                {filtered.map((e) => (
                  <Row key={e.id} entry={e} type={type} href={`${base}/${e.id}`} sortable={sortable} />
                ))}
              </ul>
            </SortableContext>
          </DndContext>
          {!filtered.length && <p className="py-8 text-center text-sm text-ink-3">Nothing matches “{q}”.</p>}
        </>
      )}
    </div>
  );
}
