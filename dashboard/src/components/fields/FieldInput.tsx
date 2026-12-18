import {
  DndContext, PointerSensor, KeyboardSensor, closestCenter, useSensor, useSensors, type DragEndEvent,
} from '@dnd-kit/core';
import { SortableContext, arrayMove, rectSortingStrategy, sortableKeyboardCoordinates, useSortable } from '@dnd-kit/sortable';
import { CSS } from '@dnd-kit/utilities';
import { ArrowDown, ArrowUp, ChevronRight, FileText, ImagePlus, Plus, Trash2, X } from 'lucide-react';
import { useState, type DragEvent, type ReactNode } from 'react';
import { useSite } from '@/lib/queries';
import type { BlockVariant, Field, FileValue, ImageValue, LinkValue } from '@/lib/types';
import { cn } from '@/lib/utils';
import { Button } from '../ui/button';
import { FormField, Input, Select, Textarea } from '../ui/input';
import { Menu, MenuContent, MenuItem, MenuTrigger } from '../ui/menu';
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

/**
 * Fields that take the full width of a two-column layout. An image needs room for its
 * preview and its Replace/Remove buttons; squeezed into half a narrow panel, the buttons
 * spilled under the next field and could not be clicked.
 */
export const WIDE_TYPES = new Set(['textarea', 'richtext', 'image', 'gallery', 'list', 'group', 'blocks', 'strings', 'file']);

/**
 * Site-relative image paths (like /images/a.webp) live on the website, not on the
 * dashboard: preview them from the site's own address.
 */
export function useAssetUrl(siteId: string) {
  const site = useSite(siteId);
  const origins = (site.data?.allowedOrigins ?? []).filter((o) => o !== '*');
  const base = origins.find((o) => !/localhost|127\.0\.0\.1/.test(o)) ?? origins[0];
  return (url: string | undefined) => (url && url.startsWith('/') && !url.startsWith('//') && base ? base + url : url ?? '');
}

export function FieldInput(props: Props) {
  const { field, errors, path } = props;
  const error = errors[path];
  if (field.type === 'group') return <GroupField {...props} />;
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
      return <Input id={id} value={str} onChange={(e) => onChange(e.target.value)} aria-invalid={invalid} maxLength={2000} />;
    case 'textarea':
      return <Textarea id={id} value={str} onChange={(e) => onChange(e.target.value)} aria-invalid={invalid} rows={str.length > 400 ? 8 : 4} maxLength={100_000} />;
    case 'url':
      return <Input id={id} value={str} placeholder="https://… or /page" onChange={(e) => onChange(e.target.value)} aria-invalid={invalid} />;
    case 'id':
      return (
        <Input id={id} value={str} placeholder="Filled in automatically" className="max-w-xs font-mono text-xs"
          onChange={(e) => onChange(e.target.value.replace(/[^A-Za-z0-9_-]/g, ''))} aria-invalid={invalid} />
      );
    case 'youtube':
      return <YoutubeField id={id} value={str} onChange={onChange} invalid={invalid} />;
    case 'color':
      return <ColorField id={id} field={field} value={str} onChange={onChange} />;
    case 'strings':
      return <StringsField id={id} value={Array.isArray(value) ? (value as string[]) : []} onChange={onChange} />;
    case 'file':
      return <FileField siteId={siteId} value={value as FileValue | null} onChange={onChange} />;
    case 'group':
      return null; // rendered by GroupField
    case 'blocks':
      return (
        <BlocksField
          field={field} siteId={siteId} errors={errors} path={path}
          value={Array.isArray(value) ? (value as Record<string, unknown>[]) : []}
          onChange={onChange}
        />
      );
    case 'richtext':
      return <RichTextEditor id={id} value={str} onChange={onChange} invalid={invalid} />;
    case 'number':
      return (
        <Input
          id={id}
          type="number"
          inputMode="decimal"
          className="max-w-[200px]"
          min={field.min}
          max={field.max}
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
        <Select id={id} value={str} onChange={(e) => onChange(e.target.value)} aria-invalid={invalid} className="max-w-sm">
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
  const asset = useAssetUrl(siteId);
  const { handlers, over, busy } = useDropUpload(siteId, (imgs) => imgs[0] && onChange(imgs[0]));

  return (
    <div {...handlers}>
      {value?.url ? (
        <div className="flex flex-wrap gap-3 rounded-lg bg-surface p-2.5 shadow-card">
          <img src={asset(value.url)} alt={value.alt ?? ''} className="h-24 w-36 shrink-0 rounded-md bg-sunken object-cover" />
          <div className="flex min-w-[11rem] flex-1 flex-col gap-2">
            <Input placeholder="Describe the image (for accessibility & SEO)" value={value.alt ?? ''} onChange={(e) => onChange({ ...value, alt: e.target.value })} />
            <div className="flex flex-wrap gap-1.5">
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

function SortableThumb({ id, img, src, onRemove }: { id: string; img: ImageValue; src: string; onRemove: () => void }) {
  const { attributes, listeners, setNodeRef, transform, transition, isDragging } = useSortable({ id });
  return (
    <div
      ref={setNodeRef}
      style={{ transform: CSS.Transform.toString(transform), transition }}
      className={cn('group relative aspect-square touch-none overflow-hidden rounded-md bg-sunken shadow-card', isDragging && 'z-10 opacity-80 shadow-pop')}
      {...attributes}
      {...listeners}
    >
      <img src={src} alt={img.alt ?? ''} className="size-full cursor-grab object-cover active:cursor-grabbing" draggable={false} />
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
  const asset = useAssetUrl(siteId);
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
                <SortableThumb key={ids[i]} id={ids[i]!} img={img} src={asset(img.url)} onRemove={() => onChange(value.filter((_, j) => j !== i))} />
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

/* ------------------------- Nested containers ------------------------- */

type Item = Record<string, unknown>;

/** Lays out a set of sub-fields in two columns, wide ones spanning both. */
function SubFields({
  fields, value, onChange, siteId, errors, path,
}: { fields: Field[]; value: Item; onChange: (v: Item) => void; siteId: string; errors: Errors; path: string }) {
  return (
    <div className="grid gap-4 sm:grid-cols-2">
      {fields.map((f) => (
        <div key={f.key} className={cn(WIDE_TYPES.has(f.type) && 'sm:col-span-2')}>
          <FieldInput
            field={f}
            siteId={siteId}
            errors={errors}
            path={`${path}.${f.key}`}
            value={value[f.key]}
            onChange={(v) => onChange({ ...value, [f.key]: v })}
          />
        </div>
      ))}
    </div>
  );
}

const hasErrorUnder = (errors: Errors, path: string) => Object.keys(errors).some((k) => k === path || k.startsWith(`${path}.`));

/** A group of fields shown as one titled box. */
function GroupField({ field, value, onChange, siteId, errors, path }: Props) {
  const v = value && typeof value === 'object' && !Array.isArray(value) ? (value as Item) : {};
  return (
    <fieldset className="rounded-lg bg-surface p-3.5 shadow-card">
      <legend className="sr-only">{field.label}</legend>
      <div className="mb-3">
        <p className="text-sm font-medium">{field.label}</p>
        {field.help && <p className="mt-0.5 text-xs text-ink-3">{field.help}</p>}
      </div>
      <SubFields fields={field.fields ?? []} value={v} onChange={onChange} siteId={siteId} errors={errors} path={path} />
    </fieldset>
  );
}

/** Short readable title for a list item or block, from its own content. */
function summarize(fields: Field[], item: Item, prefer?: string): string | undefined {
  const keys = prefer ? [prefer, ...fields.map((f) => f.key)] : fields.map((f) => f.key);
  for (const k of keys) {
    const f = fields.find((x) => x.key === k);
    if (!f || !['text', 'textarea', 'select', 'date', 'number', 'url'].includes(f.type)) continue;
    const v = item[k];
    if ((typeof v === 'string' && v.trim()) || typeof v === 'number') {
      const text = String(v).replace(/\s+/g, ' ').trim();
      return text.length > 80 ? `${text.slice(0, 80)}…` : text;
    }
  }
  return undefined;
}

/** One collapsible item in a list or page-sections field. */
function ItemShell({
  title, kind, index, count, open, onToggle, onMove, onRemove, invalid, children,
}: {
  title: string; kind?: string; index: number; count: number; open: boolean; invalid: boolean;
  onToggle: () => void; onMove: (d: -1 | 1) => void; onRemove: () => void; children: ReactNode;
}) {
  return (
    <div className={cn('rounded-lg bg-surface shadow-card', invalid && 'shadow-[0_0_0_1.5px_hsl(var(--danger)/0.6)]')}>
      <div className={cn('flex items-center gap-1 py-1 pl-1.5 pr-1.5', open && 'border-b border-line/[0.06]')}>
        <button
          type="button"
          onClick={onToggle}
          aria-expanded={open}
          className="flex min-w-0 flex-1 items-center gap-2 rounded-md px-1.5 py-1 text-left hover:bg-ink/[0.03]"
        >
          <ChevronRight className={cn('size-4 shrink-0 text-ink-3 transition-transform', open && 'rotate-90')} />
          {kind && <span className="shrink-0 rounded bg-ink/[0.06] px-1.5 py-0.5 text-[11px] font-medium text-ink-2">{kind}</span>}
          <span className="min-w-0 truncate text-sm font-medium">{title}</span>
        </button>
        <Button size="icon-sm" variant="ghost" disabled={index === 0} onClick={() => onMove(-1)} aria-label="Move up"><ArrowUp /></Button>
        <Button size="icon-sm" variant="ghost" disabled={index === count - 1} onClick={() => onMove(1)} aria-label="Move down"><ArrowDown /></Button>
        <Button size="icon-sm" variant="danger-ghost" onClick={onRemove} aria-label="Remove"><Trash2 /></Button>
      </div>
      {open && <div className="p-3.5">{children}</div>}
    </div>
  );
}

/** Which items are expanded; new items open, and short lists start open. */
function useOpenItems(count: number) {
  const [open, setOpen] = useState<Set<number>>(() => new Set(count <= 2 ? [...Array(count).keys()] : []));
  return {
    isOpen: (i: number) => open.has(i),
    toggle: (i: number) => setOpen((s) => { const n = new Set(s); if (n.has(i)) n.delete(i); else n.add(i); return n; }),
    add: (i: number) => setOpen((s) => new Set(s).add(i)),
    /** Keep open state attached to the items when they move or are removed. */
    remap: (fn: (i: number) => number | null) =>
      setOpen((s) => new Set([...s].map(fn).filter((i): i is number => i !== null))),
  };
}

function moveIndex(i: number, from: number, to: number) {
  if (i === from) return to;
  if (from < to && i > from && i <= to) return i - 1;
  if (from > to && i >= to && i < from) return i + 1;
  return i;
}

function ListField({
  field, value, onChange, siteId, errors, path,
}: { field: Field; value: Item[]; onChange: (v: unknown) => void; siteId: string; errors: Errors; path: string }) {
  const sub = field.fields ?? [];
  const open = useOpenItems(value.length);
  const singular = field.label.replace(/ies$/, 'y').replace(/s$/, '').toLowerCase() || 'item';

  const move = (i: number, d: -1 | 1) => {
    onChange(arrayMove(value, i, i + d));
    open.remap((k) => moveIndex(k, i, i + d));
  };
  const remove = (i: number) => {
    onChange(value.filter((_, j) => j !== i));
    open.remap((k) => (k === i ? null : k > i ? k - 1 : k));
  };

  // A list of one short field reads better as plain rows than as collapsible cards.
  const only = sub.length === 1 && ['text', 'url', 'date', 'number'].includes(sub[0]!.type) ? sub[0]! : null;
  if (only) {
    return (
      <div className="space-y-1.5">
        {value.map((item, i) => (
          <div key={i} className="flex items-center gap-1">
            <Input
              value={typeof item[only.key] === 'string' || typeof item[only.key] === 'number' ? String(item[only.key]) : ''}
              aria-label={`${only.label} ${i + 1}`}
              aria-invalid={!!errors[`${path}.${i}.${only.key}`]}
              onChange={(e) => onChange(value.map((it, j) => (j === i ? { ...it, [only.key]: e.target.value } : it)))}
            />
            <Button size="icon-sm" variant="ghost" disabled={i === 0} onClick={() => move(i, -1)} aria-label="Move up"><ArrowUp /></Button>
            <Button size="icon-sm" variant="danger-ghost" onClick={() => remove(i)} aria-label="Remove"><Trash2 /></Button>
          </div>
        ))}
        <Button size="sm" variant="ghost" className="text-ink" onClick={() => onChange([...value, {}])}><Plus /> Add {singular}</Button>
      </div>
    );
  }

  return (
    <div className="space-y-2">
      {value.map((item, i) => (
        <ItemShell
          key={i}
          index={i}
          count={value.length}
          title={summarize(sub, item, field.summary) ?? `${field.label} ${i + 1}`}
          open={open.isOpen(i)}
          invalid={hasErrorUnder(errors, `${path}.${i}`)}
          onToggle={() => open.toggle(i)}
          onMove={(d) => move(i, d)}
          onRemove={() => remove(i)}
        >
          <SubFields
            fields={sub}
            value={item}
            siteId={siteId}
            errors={errors}
            path={`${path}.${i}`}
            onChange={(next) => onChange(value.map((it, j) => (j === i ? next : it)))}
          />
        </ItemShell>
      ))}
      <Button size="sm" variant="ghost" className="text-ink" onClick={() => { onChange([...value, {}]); open.add(value.length); }}>
        <Plus /> Add {singular}
      </Button>
    </div>
  );
}

/** Page sections: an ordered list of blocks, each one of several kinds. */
function BlocksField({
  field, value, onChange, siteId, errors, path,
}: { field: Field; value: Item[]; onChange: (v: unknown) => void; siteId: string; errors: Errors; path: string }) {
  const variants = field.variants ?? [];
  const byKey = new Map(variants.map((v) => [v.key, v]));
  const open = useOpenItems(value.length);

  const move = (i: number, d: -1 | 1) => {
    onChange(arrayMove(value, i, i + d));
    open.remap((k) => moveIndex(k, i, i + d));
  };
  const remove = (i: number) => {
    onChange(value.filter((_, j) => j !== i));
    open.remap((k) => (k === i ? null : k > i ? k - 1 : k));
  };
  const add = (v: BlockVariant) => {
    onChange([...value, { type: v.key }]);
    open.add(value.length);
  };

  return (
    <div className="space-y-2">
      {value.length === 0 && <p className="text-sm text-ink-3">No sections yet.</p>}
      {value.map((item, i) => {
        const v = byKey.get(String(item.type));
        return (
          <ItemShell
            key={i}
            index={i}
            count={value.length}
            kind={v?.label ?? 'Unknown'}
            title={(v && summarize(v.fields, item)) ?? ''}
            open={open.isOpen(i)}
            invalid={hasErrorUnder(errors, `${path}.${i}`)}
            onToggle={() => open.toggle(i)}
            onMove={(d) => move(i, d)}
            onRemove={() => remove(i)}
          >
            {v ? (
              <>
                {v.hint && <p className="mb-3 text-xs text-ink-3">{v.hint}</p>}
                <SubFields
                  fields={v.fields}
                  value={item}
                  siteId={siteId}
                  errors={errors}
                  path={`${path}.${i}`}
                  onChange={(next) => onChange(value.map((it, j) => (j === i ? { ...next, type: item.type } : it)))}
                />
              </>
            ) : (
              <p className="text-sm text-ink-3">This kind of section is no longer part of the content model. Remove it, or ask the site owner.</p>
            )}
          </ItemShell>
        );
      })}
      <Menu>
        <MenuTrigger asChild>
          <Button size="sm" variant="ghost" className="text-ink"><Plus /> Add section</Button>
        </MenuTrigger>
        <MenuContent className="max-h-[320px] overflow-y-auto">
          {variants.map((v) => (
            <MenuItem key={v.key} onSelect={() => add(v)} className="h-auto py-1.5">
              <span className="flex flex-col">
                <span>{v.label}</span>
                {v.hint && <span className="text-xs text-ink-3">{v.hint}</span>}
              </span>
            </MenuItem>
          ))}
        </MenuContent>
      </Menu>
    </div>
  );
}

/* ---------------------------- Small fields ---------------------------- */

function StringsField({ id, value, onChange }: { id: string; value: string[]; onChange: (v: unknown) => void }) {
  return (
    <div className="space-y-1.5">
      {value.map((line, i) => (
        <div key={i} className="flex items-center gap-1">
          <Input
            id={i === 0 ? id : undefined}
            value={line}
            aria-label={`Line ${i + 1}`}
            onChange={(e) => onChange(value.map((l, j) => (j === i ? e.target.value : l)))}
            onKeyDown={(e) => {
              if (e.key === 'Enter') { e.preventDefault(); onChange([...value.slice(0, i + 1), '', ...value.slice(i + 1)]); }
            }}
          />
          <Button size="icon-sm" variant="ghost" disabled={i === 0} onClick={() => onChange(arrayMove(value, i, i - 1))} aria-label="Move up"><ArrowUp /></Button>
          <Button size="icon-sm" variant="danger-ghost" onClick={() => onChange(value.filter((_, j) => j !== i))} aria-label="Remove line"><Trash2 /></Button>
        </div>
      ))}
      <Button size="sm" variant="ghost" className="text-ink" onClick={() => onChange([...value, ''])}><Plus /> Add line</Button>
    </div>
  );
}

const YOUTUBE_ID = /^[\w-]{11}$/;

function youtubeIdOf(v: string): string {
  const s = v.trim();
  if (YOUTUBE_ID.test(s)) return s;
  const m = /(?:youtu\.be\/|[?&]v=|\/(?:embed|shorts|live)\/)([\w-]{11})/.exec(s);
  return m ? m[1]! : s;
}

function YoutubeField({ id, value, onChange, invalid }: { id: string; value: string; onChange: (v: unknown) => void; invalid: boolean }) {
  const vid = YOUTUBE_ID.test(value) ? value : null;
  return (
    <div className="flex flex-col gap-2 sm:flex-row sm:items-start">
      <Input id={id} value={value} placeholder="Paste a YouTube link" aria-invalid={invalid} onChange={(e) => onChange(youtubeIdOf(e.target.value))} />
      {vid && <img src={`https://i.ytimg.com/vi/${vid}/mqdefault.jpg`} alt="" className="h-[68px] w-[120px] shrink-0 rounded-md bg-sunken object-cover" />}
    </div>
  );
}

/** Approximate swatches for common palette names (display only). */
const SWATCHES: Record<string, string> = {
  blue: '#2563eb', navy: '#1e2a5a', sky: '#38bdf8', green: '#16a34a', emerald: '#059669', teal: '#0d9488',
  red: '#dc2626', maroon: '#7f1d1d', orange: '#ea580c', amber: '#d97706', yellow: '#facc15', gold: '#c9a227',
  purple: '#7c3aed', violet: '#7c3aed', pink: '#db2777', rose: '#e11d48', gray: '#6b7280', grey: '#6b7280',
  slate: '#475569', black: '#111111', white: '#ffffff', cream: '#f5efe0', brown: '#78350f', indigo: '#4f46e5',
};

function ColorField({ id, field, value, onChange }: { id: string; field: Field; value: string; onChange: (v: unknown) => void }) {
  return (
    <div id={id} role="radiogroup" className="flex flex-wrap gap-1.5">
      {!field.required && (
        <button type="button" role="radio" aria-checked={value === ''} onClick={() => onChange('')}
          className={cn('h-8 rounded-full px-3 text-xs ring-1 ring-line/15', value === '' && 'ring-2 ring-accent')}>Default</button>
      )}
      {(field.options ?? []).map((o) => (
        <button key={o} type="button" role="radio" aria-checked={value === o} onClick={() => onChange(o)}
          className={cn('flex h-8 items-center gap-2 rounded-full pl-1.5 pr-3 text-xs ring-1 ring-line/15', value === o && 'ring-2 ring-accent')}>
          <span className="size-5 rounded-full ring-1 ring-black/10" style={{ background: SWATCHES[o] ?? o }} />
          {o}
        </button>
      ))}
    </div>
  );
}

function FileField({ siteId, value, onChange }: { siteId: string; value: FileValue | null; onChange: (v: unknown) => void }) {
  const [open, setOpen] = useState(false);
  const asset = useAssetUrl(siteId);
  return (
    <div>
      {value?.url ? (
        <div className="flex items-center gap-3 rounded-lg bg-surface p-2.5 shadow-card">
          <div className="grid size-10 shrink-0 place-items-center rounded-md bg-sunken"><FileText className="size-5 text-ink-3" /></div>
          <div className="min-w-0 flex-1">
            <Input value={value.name ?? ''} placeholder="Name shown on the site" onChange={(e) => onChange({ ...value, name: e.target.value })} />
            <a href={asset(value.url)} target="_blank" rel="noreferrer" className="mt-1 block truncate text-xs text-ink-3 hover:underline">{value.url}</a>
          </div>
          <div className="flex shrink-0 gap-1.5">
            <Button size="sm" onClick={() => setOpen(true)}>Replace</Button>
            <Button size="sm" variant="danger-ghost" onClick={() => onChange(null)}>Remove</Button>
          </div>
        </div>
      ) : (
        <Button size="sm" onClick={() => setOpen(true)}><FileText /> Choose a file</Button>
      )}
      <MediaPicker
        siteId={siteId}
        open={open}
        onOpenChange={setOpen}
        imagesOnly={false}
        onPick={([m]) => m && onChange({ url: m.url, name: value?.name || m.name.replace(/\.[^.]+$/, ''), mediaId: m.id })}
      />
    </div>
  );
}
