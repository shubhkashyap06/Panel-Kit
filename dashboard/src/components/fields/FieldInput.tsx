import {
  DndContext, PointerSensor, KeyboardSensor, closestCenter, useSensor, useSensors, type DragEndEvent,
} from '@dnd-kit/core';
import { SortableContext, arrayMove, rectSortingStrategy, sortableKeyboardCoordinates, useSortable } from '@dnd-kit/sortable';
import { CSS } from '@dnd-kit/utilities';
import { ArrowDown, ArrowUp, ImagePlus, Plus, Trash2, X } from 'lucide-react';
import { useState, type DragEvent } from 'react';
import type { Field, ImageValue, LinkValue } from '@/lib/types';
import { cn } from '@/lib/utils';
import { Button } from '../ui/button';
import { FormField, Input, Select, Textarea } from '../ui/input';
import { Switch } from '../ui/switch';
import { MediaPicker, UploadProgress, useUploader } from './MediaPicker';
import { RichTextEditor } from './RichTextEditor';

export type Errors = Record<string, string>;

interface Props {
  field: Field;
  value: unknown;
  onChange: (v: unknown) => void;
  siteId: string;
  errors: Errors;
  /** Dotted path of this field, used to look up nested errors. */
  path: string;
}

export function FieldInput(props: Props) {
  const { field, errors, path } = props;
  const error = errors[path];
  const label = field.type === 'boolean' ? undefined : field.label;
  return (
    <FormField label={label} help={field.help} error={error} required={field.required}>
      {(id) => <Control {...props} id={id} invalid={!!error} />}
    </FormField>
  );
}

function Control({ field, value, onChange, siteId, errors, path, id, invalid }: Props & { id: string; invalid: boolean }) {
  const str = typeof value === 'string' ? value : '';
  switch (field.type) {
    case 'text':
      return <Input id={id} value={str} onChange={(e) => onChange(e.target.value)} aria-invalid={invalid} maxLength={500} />;
    case 'textarea':
      return <Textarea id={id} value={str} onChange={(e) => onChange(e.target.value)} aria-invalid={invalid} rows={4} maxLength={5000} />;
    case 'richtext':
      return <RichTextEditor id={id} value={str} onChange={onChange} invalid={invalid} />;
    case 'number':
      return (
        <Input
          id={id}
          type="number"
          inputMode="decimal"
          className="max-w-[200px]"
          value={typeof value === 'number' ? value : ''}
          onChange={(e) => onChange(e.target.value === '' ? null : Number(e.target.value))}
          aria-invalid={invalid}
        />
      );
    case 'boolean':
      return (
        <label htmlFor={id} className="flex cursor-pointer items-center gap-3">
          <Switch id={id} checked={value === true} onCheckedChange={onChange} />
          <span className="text-sm font-medium">{field.label}</span>
        </label>
      );
    case 'date':
      return <Input id={id} type="date" className="max-w-[200px]" value={str.slice(0, 10)} onChange={(e) => onChange(e.target.value)} aria-invalid={invalid} />;
    case 'select':
      return (
        <Select id={id} value={str} onChange={(e) => onChange(e.target.value || null)} aria-invalid={invalid} className="max-w-sm">
          <option value="">—</option>
          {field.options?.map((o) => <option key={o} value={o}>{o}</option>)}
        </Select>
      );
    case 'link': {
      const v = (value as LinkValue | null) ?? { label: '', url: '' };
      return (
        <div className="grid gap-2 sm:grid-cols-[1fr_1.4fr]">
          <Input id={id} placeholder="Button text" value={v.label ?? ''} onChange={(e) => onChange({ ...v, label: e.target.value })} />
          <Input placeholder="https://… or /page" value={v.url ?? ''} onChange={(e) => onChange({ ...v, url: e.target.value })} aria-invalid={invalid} />
        </div>
      );
    }
    case 'image':
      return <ImageField siteId={siteId} value={value as ImageValue | null} onChange={onChange} />;
    case 'gallery':
      return <GalleryField siteId={siteId} value={Array.isArray(value) ? (value as ImageValue[]) : []} onChange={onChange} />;
    case 'list':
      return (
        <ListField
          field={field}
          siteId={siteId}
          errors={errors}
          path={path}
          value={Array.isArray(value) ? (value as Record<string, unknown>[]) : []}
          onChange={onChange}
        />
      );
  }
}

/* ------------------------------ Image ------------------------------ */

function useDropUpload(siteId: string, onFiles: (urls: ImageValue[]) => void) {
  const { upload, busy } = useUploader(siteId);
  const [over, setOver] = useState(false);
  const handlers = {
    onDragOver: (e: DragEvent) => { e.preventDefault(); setOver(true); },
    onDragLeave: () => setOver(false),
    onDrop: async (e: DragEvent) => {
      e.preventDefault();
      setOver(false);
      const files = Array.from(e.dataTransfer.files).filter((f) => f.type.startsWith('image/'));
      if (!files.length) return;
      const media = await upload(files);
      onFiles(media.map((m) => ({ url: m.url, alt: m.alt, mediaId: m.id })));
    },
  };
  return { handlers, over, busy };
}

function ImageField({ siteId, value, onChange }: { siteId: string; value: ImageValue | null; onChange: (v: unknown) => void }) {
  const [open, setOpen] = useState(false);
  const { handlers, over, busy } = useDropUpload(siteId, (imgs) => imgs[0] && onChange(imgs[0]));

  return (
    <div {...handlers}>
      {value?.url ? (
        <div className="flex gap-4 rounded-lg bg-surface p-2.5 shadow-card">
          <img src={value.url} alt={value.alt ?? ''} className="h-24 w-36 shrink-0 rounded-md bg-sunken object-cover" />
          <div className="flex min-w-0 flex-1 flex-col gap-2">
            <Input placeholder="Describe the image (for accessibility & SEO)" value={value.alt ?? ''} onChange={(e) => onChange({ ...value, alt: e.target.value })} />
            <div className="flex gap-1.5">
              <Button size="sm" onClick={() => setOpen(true)}>Replace</Button>
              <Button size="sm" variant="danger-ghost" onClick={() => onChange(null)}>Remove</Button>
            </div>
          </div>
        </div>
      ) : (
        <button
          type="button"
          onClick={() => setOpen(true)}
          className={cn(
            'flex h-28 w-full flex-col items-center justify-center gap-1.5 rounded-lg border border-dashed border-line/20 text-sm text-ink-2 transition-colors hover:border-line/35 hover:bg-ink/[0.02]',
            over && 'border-accent bg-accent-soft/50',
          )}
        >
          {busy ? <UploadProgress busy={busy} /> : (
            <>
              <ImagePlus className="size-5 text-ink-3" />
              <span><span className="font-medium text-ink">Choose an image</span> or drop one here</span>
            </>
          )}
        </button>
      )}
      <MediaPicker
        siteId={siteId}
        open={open}
        onOpenChange={setOpen}
        onPick={([m]) => m && onChange({ url: m.url, alt: m.alt || value?.alt || '', mediaId: m.id })}
      />
    </div>
  );
}

/* ----------------------------- Gallery ----------------------------- */

function SortableThumb({ id, img, onRemove }: { id: string; img: ImageValue; onRemove: () => void }) {
  const { attributes, listeners, setNodeRef, transform, transition, isDragging } = useSortable({ id });
  return (
    <div
      ref={setNodeRef}
      style={{ transform: CSS.Transform.toString(transform), transition }}
      className={cn('group relative aspect-square touch-none overflow-hidden rounded-md bg-sunken shadow-card', isDragging && 'z-10 opacity-80 shadow-pop')}
      {...attributes}
      {...listeners}
    >
      <img src={img.url} alt={img.alt ?? ''} className="size-full cursor-grab object-cover active:cursor-grabbing" draggable={false} />
      <button
        type="button"
        onPointerDown={(e) => e.stopPropagation()}
        onClick={onRemove}
        className="glass absolute right-1 top-1 grid size-6 place-items-center rounded-full opacity-0 transition-opacity group-hover:opacity-100 focus:opacity-100"
        aria-label="Remove image"
      >
        <X className="size-3.5" />
      </button>
    </div>
  );
}

function GalleryField({ siteId, value, onChange }: { siteId: string; value: ImageValue[]; onChange: (v: unknown) => void }) {
  const [open, setOpen] = useState(false);
  const { handlers, over, busy } = useDropUpload(siteId, (imgs) => onChange([...value, ...imgs]));
  const sensors = useSensors(
    useSensor(PointerSensor, { activationConstraint: { distance: 4 } }),
    useSensor(KeyboardSensor, { coordinateGetter: sortableKeyboardCoordinates }),
  );
  const ids = value.map((img, i) => `${i}:${img.url}`);

  function onDragEnd(e: DragEndEvent) {
    if (!e.over || e.active.id === e.over.id) return;
    onChange(arrayMove(value, ids.indexOf(String(e.active.id)), ids.indexOf(String(e.over.id))));
  }

  return (
    <div {...handlers} className={cn('rounded-lg p-2.5 shadow-card bg-surface', over && 'shadow-[0_0_0_2px_hsl(var(--accent))]')}>
      {value.length > 0 && (
        <DndContext sensors={sensors} collisionDetection={closestCenter} onDragEnd={onDragEnd}>
          <SortableContext items={ids} strategy={rectSortingStrategy}>
            <div className="mb-2.5 grid grid-cols-4 gap-2 sm:grid-cols-6">
              {value.map((img, i) => (
                <SortableThumb key={ids[i]} id={ids[i]!} img={img} onRemove={() => onChange(value.filter((_, j) => j !== i))} />
              ))}
            </div>
          </SortableContext>
        </DndContext>
      )}
      <div className="flex items-center gap-3">
        <Button size="sm" onClick={() => setOpen(true)}><ImagePlus /> Add images</Button>
        {busy ? <UploadProgress busy={busy} /> : (
          <span className="text-xs text-ink-3">{value.length ? `${value.length} image${value.length > 1 ? 's' : ''} · drag to reorder` : 'or drop images here'}</span>
        )}
      </div>
      <MediaPicker
        siteId={siteId}
        open={open}
        onOpenChange={setOpen}
        multiple
        onPick={(items) => onChange([...value, ...items.map((m) => ({ url: m.url, alt: m.alt, mediaId: m.id }))])}
      />
    </div>
  );
}

/* ------------------------------ List ------------------------------- */

function ListField({
  field, value, onChange, siteId, errors, path,
}: { field: Field; value: Record<string, unknown>[]; onChange: (v: unknown) => void; siteId: string; errors: Errors; path: string }) {
  const sub = field.fields ?? [];
  const move = (i: number, d: -1 | 1) => onChange(arrayMove(value, i, i + d));
  const itemTitle = (item: Record<string, unknown>, i: number) => {
    const first = sub.find((f) => f.type === 'text');
    const v = first ? item[first.key] : undefined;
    return typeof v === 'string' && v.trim() ? v : `Item ${i + 1}`;
  };

  return (
    <div className="space-y-2">
      {value.map((item, i) => (
        <div key={i} className="rounded-lg bg-surface shadow-card">
          <div className="flex items-center gap-1 border-b border-line/[0.06] py-1.5 pl-3 pr-1.5">
            <span className="min-w-0 flex-1 truncate text-sm font-medium">{itemTitle(item, i)}</span>
            <Button size="icon-sm" variant="ghost" disabled={i === 0} onClick={() => move(i, -1)} aria-label="Move up"><ArrowUp /></Button>
            <Button size="icon-sm" variant="ghost" disabled={i === value.length - 1} onClick={() => move(i, 1)} aria-label="Move down"><ArrowDown /></Button>
            <Button size="icon-sm" variant="danger-ghost" onClick={() => onChange(value.filter((_, j) => j !== i))} aria-label="Remove item"><Trash2 /></Button>
          </div>
          <div className="grid gap-4 p-3 sm:grid-cols-2">
            {sub.map((f) => (
              <div key={f.key} className={cn((f.type === 'textarea' || f.type === 'richtext' || f.type === 'gallery') && 'sm:col-span-2')}>
                <FieldInput
                  field={f}
                  siteId={siteId}
                  errors={errors}
                  path={`${path}.${i}.${f.key}`}
                  value={item[f.key]}
                  onChange={(v) => onChange(value.map((it, j) => (j === i ? { ...it, [f.key]: v } : it)))}
                />
              </div>
            ))}
          </div>
        </div>
      ))}
      <Button size="sm" variant="ghost" className="text-ink" onClick={() => onChange([...value, {}])}>
        <Plus /> Add {field.label.toLowerCase().replace(/s$/, '') || 'item'}
      </Button>
    </div>
  );
}
