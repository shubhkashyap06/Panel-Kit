import {
  DndContext, KeyboardSensor, PointerSensor, closestCenter, useSensor, useSensors, type DragEndEvent,
} from '@dnd-kit/core';
import { SortableContext, arrayMove, sortableKeyboardCoordinates, useSortable, verticalListSortingStrategy } from '@dnd-kit/sortable';
import { CSS } from '@dnd-kit/utilities';
import { useMutation, useQueryClient } from '@tanstack/react-query';
import { ChevronDown, ChevronRight, GripVertical, Plus, Trash2, X } from 'lucide-react';
import { useEffect, useRef, useState, type ReactNode } from 'react';
import { Link, useBlocker, useNavigate, useParams } from 'react-router-dom';
import { toast } from 'sonner';
import { useSiteContext } from '@/components/SiteLayout';
import { Button } from '@/components/ui/button';
import { ConfirmDialog } from '@/components/ui/dialog';
import { FormField, Input, Select, Textarea } from '@/components/ui/input';
import { Menu, MenuContent, MenuItem, MenuTrigger } from '@/components/ui/menu';
import { Badge, ErrorState, LoadingRows } from '@/components/ui/misc';
import { Segmented, Switch } from '@/components/ui/switch';
import { api, errorMessage } from '@/lib/api';
import { ADVANCED_FIELD_TYPES, FIELD_TYPE_META, FIELD_TYPE_ORDER } from '@/lib/fieldTypes';
import { qk, useType } from '@/lib/queries';
import type { ContentType, Field, FieldType } from '@/lib/types';
import { camelKey, cn, slugify } from '@/lib/utils';
import { OwnerOnly } from './SchemaPage';

interface DraftField {
  _id: string;
  _isNew: boolean;
  _keyTouched: boolean;
  _optionsText: string;
  key: string;
  label: string;
  type: FieldType;
  required: boolean;
  help: string;
  fields: DraftField[];
}

let seq = 0;
const uid = () => `f${++seq}_${Math.random().toString(36).slice(2, 7)}`;

function toDraft(f: Field, isNew = false): DraftField {
  return {
    _id: uid(), _isNew: isNew, _keyTouched: !isNew, _optionsText: (f.options ?? []).join('\n'),
    key: f.key, label: f.label, type: f.type, required: !!f.required, help: f.help ?? '',
    fields: (f.fields ?? []).map((s) => toDraft(s, isNew)),
  };
}

function fromDraft(d: DraftField): Field {
  const out: Field = { key: d.key, label: d.label.trim(), type: d.type };
  if (d.required) out.required = true;
  if (d.help.trim()) out.help = d.help.trim();
  if (d.type === 'select') out.options = d._optionsText.split('\n').map((s) => s.trim()).filter(Boolean);
  if (d.type === 'list') out.fields = d.fields.map(fromDraft);
  return out;
}

function newField(type: FieldType, existing: DraftField[]): DraftField {
  const label = FIELD_TYPE_META[type].label;
  let key = camelKey(label);
  let n = 2;
  while (existing.some((f) => f.key === key)) key = `${camelKey(label)}${n++}`;
  return {
    _id: uid(), _isNew: true, _keyTouched: false, _optionsText: '', key, label, type, required: false, help: '',
    fields: type === 'list' ? [{ ...newField('text', []), label: 'Title', key: 'title' }] : [],
  };
}

function AddFieldMenu({ onAdd, allowList = true, children }: { onAdd: (t: FieldType) => void; allowList?: boolean; children: ReactNode }) {
  return (
    <Menu>
      <MenuTrigger asChild>{children}</MenuTrigger>
      <MenuContent className="w-[300px]">
        {FIELD_TYPE_ORDER.filter((t) => allowList || t !== 'list').map((t) => (
          <MenuItem key={t} onSelect={() => onAdd(t)} className="h-auto py-1.5" icon={FIELD_TYPE_META[t].icon}>
            <span className="flex flex-col">
              <span className="text-sm">{FIELD_TYPE_META[t].label}</span>
              <span className="text-2xs text-ink-3">{FIELD_TYPE_META[t].description}</span>
            </span>
          </MenuItem>
        ))}
      </MenuContent>
    </Menu>
  );
}

function FieldEditor({
  field, onChange, onRemove, nested, dragHandle, open, onToggle,
}: {
  field: DraftField;
  onChange: (f: DraftField) => void;
  onRemove: () => void;
  nested?: boolean;
  dragHandle?: ReactNode;
  open: boolean;
  onToggle: () => void;
}) {
  const set = (patch: Partial<DraftField>) => onChange({ ...field, ...patch });
  const meta = FIELD_TYPE_META[field.type];

  return (
    <div className={cn('bg-surface', nested ? 'rounded-md shadow-card' : '')}>
      <div className="flex items-center gap-2 py-2 pl-2 pr-2">
        {dragHandle}
        <button type="button" onClick={onToggle} className="flex min-w-0 flex-1 items-center gap-2.5 text-left">
          <span className="grid size-7 shrink-0 place-items-center rounded-md bg-sunken text-ink-3 [&_svg]:size-3.5">{meta.icon}</span>
          <span className="min-w-0 truncate text-sm font-medium">{field.label || 'Untitled field'}</span>
          <span className="hidden truncate font-mono text-2xs text-ink-3 sm:inline">{field.key}</span>
          {field.required && <Badge>Required</Badge>}
          <span className="ml-auto text-ink-3">{open ? <ChevronDown className="size-4" /> : <ChevronRight className="size-4" />}</span>
        </button>
        <Button size="icon-sm" variant="ghost" onClick={onRemove} aria-label={`Remove ${field.label}`}><X /></Button>
      </div>

      {open && (
        <div className="grid gap-4 border-t border-line/[0.06] px-4 py-4 sm:grid-cols-2">
          <FormField label="Label" help="What editors see.">
            {(id) => (
              <Input
                id={id}
                autoFocus={field._isNew}
                value={field.label}
                onChange={(e) => set({ label: e.target.value, ...(field._isNew && !field._keyTouched ? { key: camelKey(e.target.value) } : {}) })}
              />
            )}
          </FormField>
          <FormField label="Key" help={field._isNew ? 'Used by your website’s code.' : 'Can’t be changed once content exists.'}>
            {(id) => (
              <Input
                id={id}
                className="font-mono"
                value={field.key}
                disabled={!field._isNew}
                onChange={(e) => set({ key: e.target.value.replace(/[^a-zA-Z0-9_]/g, ''), _keyTouched: true })}
              />
            )}
          </FormField>
          <FormField label="Type" help={!field._isNew ? 'Changing the type may hide existing values.' : undefined}>
            {(id) => (
              <Select id={id} value={field.type} onChange={(e) => {
                const type = e.target.value as FieldType;
                set({ type, fields: type === 'list' && !field.fields.length ? [{ ...newField('text', []), label: 'Title', key: 'title' }] : field.fields });
              }}>
                {FIELD_TYPE_ORDER.filter((t) => !nested || t !== 'list').map((t) => <option key={t} value={t}>{FIELD_TYPE_META[t].label}</option>)}
              </Select>
            )}
          </FormField>
          <div className="flex items-end pb-1.5">
            <label className="flex cursor-pointer items-center gap-3 text-sm">
              <Switch checked={field.required} onCheckedChange={(v) => set({ required: v })} />
              Required to publish
            </label>
          </div>
          <FormField label="Hint for editors" className="sm:col-span-2">
            {(id) => <Input id={id} value={field.help} placeholder="Optional — e.g. “Use a landscape photo”" onChange={(e) => set({ help: e.target.value })} />}
          </FormField>
          {field.type === 'select' && (
            <FormField label="Choices" help="One per line." className="sm:col-span-2">
              {(id) => <Textarea id={id} rows={4} value={field._optionsText} onChange={(e) => set({ _optionsText: e.target.value })} placeholder={'Campus\nEvents\nSports'} />}
            </FormField>
          )}
          {field.type === 'list' && (
            <div className="sm:col-span-2">
              <div className="mb-2 text-sm font-medium">Fields in each item</div>
              <SubFields fields={field.fields} onChange={(fields) => set({ fields })} />
            </div>
          )}
        </div>
      )}
    </div>
  );
}

function SubFields({ fields, onChange }: { fields: DraftField[]; onChange: (f: DraftField[]) => void }) {
  const [openId, setOpenId] = useState<string | null>(null);
  return (
    <div className="space-y-1.5 rounded-lg bg-sunken p-2">
      {fields.map((f, i) => (
        <FieldEditor
          key={f._id}
          nested
          field={f}
          open={openId === f._id}
          onToggle={() => setOpenId(openId === f._id ? null : f._id)}
          onChange={(nf) => onChange(fields.map((x, j) => (j === i ? nf : x)))}
          onRemove={() => onChange(fields.filter((_, j) => j !== i))}
        />
      ))}
      <AddFieldMenu allowList={false} onAdd={(t) => { const nf = newField(t, fields); onChange([...fields, nf]); setOpenId(nf._id); }}>
        <Button size="sm" variant="ghost"><Plus /> Add field</Button>
      </AddFieldMenu>
    </div>
  );
}

function SortableField(props: Omit<Parameters<typeof FieldEditor>[0], 'dragHandle'>) {
  const { attributes, listeners, setNodeRef, transform, transition, isDragging } = useSortable({ id: props.field._id });
  return (
    <li ref={setNodeRef} style={{ transform: CSS.Transform.toString(transform), transition }} className={cn('relative', isDragging && 'z-10 shadow-pop')}>
      <FieldEditor
        {...props}
        dragHandle={
          <button className="grid h-7 w-5 cursor-grab touch-none place-items-center text-ink-3/60 hover:text-ink active:cursor-grabbing" aria-label="Drag to reorder" {...attributes} {...listeners}>
            <GripVertical className="size-4" />
          </button>
        }
      />
    </li>
  );
}

export function TypeEditorPage() {
  const { typeId } = useParams();
  const { siteId, isOwner } = useSiteContext();
  const existing = useType(siteId, typeId);
  if (!isOwner) return <OwnerOnly />;
  if (typeId && existing.isError) return <ErrorState message={errorMessage(existing.error)} />;
  if (typeId && !existing.data) return <LoadingRows />;
  if (existing.data && isAdvanced(existing.data.fields)) return <AdvancedTypeView type={existing.data} />;
  return <TypeForm key={typeId ?? 'new'} existing={existing.data ?? null} />;
}

function TypeForm({ existing }: { existing: ContentType | null }) {
  const { siteId } = useSiteContext();
  const qc = useQueryClient();
  const navigate = useNavigate();
  const isNew = !existing;

  const [name, setName] = useState(existing?.name ?? '');
  const [id, setId] = useState(existing?.id ?? '');
  const [idTouched, setIdTouched] = useState(!isNew);
  const [kind, setKind] = useState<'collection' | 'single'>(existing?.kind ?? 'collection');
  const [description, setDescription] = useState(existing?.description ?? '');
  const [fields, setFields] = useState<DraftField[]>(() => existing?.fields.map((f) => toDraft(f)) ?? [newField('text', [])]);
  const [openId, setOpenId] = useState<string | null>(isNew ? fields[0]?._id ?? null : null);
  const [confirmDelete, setConfirmDelete] = useState(false);
  const [saved, setSaved] = useState(false);
  const allowNav = useRef(false);

  useEffect(() => { if (!idTouched) setId(slugify(name)); }, [name, idTouched]);

  const payload = { name, kind, description: description.trim() || undefined, fields: fields.map(fromDraft) };
  const initial = JSON.stringify(existing ? { name: existing.name, kind: existing.kind, description: existing.description, fields: existing.fields } : null);
  const dirty = !saved && JSON.stringify(payload) !== initial;

  const save = useMutation({
    mutationFn: () => isNew
      ? api.post<{ data: ContentType }>(`/sites/${siteId}/types`, { id, ...payload })
      : api.put<{ data: ContentType }>(`/sites/${siteId}/types/${existing.id}`, payload),
    onSuccess: async ({ data }) => {
      setSaved(true);
      allowNav.current = true;
      await qc.invalidateQueries({ queryKey: qk.types(siteId) });
      qc.setQueryData(qk.type(siteId, data.id), data);
      toast.success(isNew ? `${data.name} created` : 'Changes saved');
      navigate(isNew ? `/s/${siteId}/c/${data.id}` : `/s/${siteId}/schema`);
    },
    onError: (e) => toast.error(errorMessage(e)),
  });

  const remove = useMutation({
    mutationFn: () => api.del(`/sites/${siteId}/types/${existing!.id}`),
    onSuccess: async () => {
      setSaved(true);
      allowNav.current = true;
      await qc.invalidateQueries({ queryKey: qk.types(siteId) });
      toast.success('Content type deleted');
      navigate(`/s/${siteId}/schema`, { replace: true });
    },
    onError: (e) => toast.error(errorMessage(e)),
  });

  const blocker = useBlocker(({ currentLocation, nextLocation }) =>
    !allowNav.current && dirty && currentLocation.pathname !== nextLocation.pathname);

  const sensors = useSensors(
    useSensor(PointerSensor, { activationConstraint: { distance: 4 } }),
    useSensor(KeyboardSensor, { coordinateGetter: sortableKeyboardCoordinates }),
  );
  function onDragEnd(e: DragEndEvent) {
    if (!e.over || e.active.id === e.over.id) return;
    const from = fields.findIndex((f) => f._id === e.active.id);
    const to = fields.findIndex((f) => f._id === e.over!.id);
    setFields(arrayMove(fields, from, to));
  }

  return (
    <div className="animate-fade-in">
      <nav className="mb-1 flex items-center gap-1 text-xs text-ink-3">
        <Link to={`/s/${siteId}/schema`} className="hover:text-ink">Content model</Link>
        <ChevronRight className="size-3" />
      </nav>
      <div className="mb-6 flex items-end justify-between gap-4">
        <h1 className="text-2xl font-semibold">{isNew ? 'New content type' : existing.name}</h1>
        {!isNew && <Button variant="danger-ghost" onClick={() => setConfirmDelete(true)}><Trash2 /> Delete</Button>}
      </div>

      <div className="max-w-[760px] space-y-6">
        <section className="card grid gap-4 p-5 sm:grid-cols-2">
          <FormField label="Name" required>
            {(fid) => <Input id={fid} autoFocus={isNew} value={name} onChange={(e) => setName(e.target.value)} placeholder="News" />}
          </FormField>
          <FormField label="ID" help={isNew ? 'Used in your website’s code.' : 'Fixed once created.'}>
            {(fid) => (
              <Input id={fid} className="font-mono" value={id} disabled={!isNew} onChange={(e) => { setIdTouched(true); setId(slugify(e.target.value)); }} />
            )}
          </FormField>
          <div className="sm:col-span-2">
            <div className="mb-1.5 text-sm font-medium">Kind</div>
            <Segmented
              value={kind}
              onChange={setKind}
              options={[{ value: 'collection', label: 'Collection' }, { value: 'single', label: 'Single page' }]}
            />
            <p className="mt-1.5 text-xs text-ink-3">
              {kind === 'collection' ? 'Many items of the same shape — news, events, team members.' : 'One set of fields — a homepage banner, contact details.'}
            </p>
          </div>
          <FormField label="Description" className="sm:col-span-2" help="Shown to editors at the top of the page.">
            {(fid) => <Input id={fid} value={description} onChange={(e) => setDescription(e.target.value)} />}
          </FormField>
        </section>

        <section>
          <div className="mb-2.5 flex items-center justify-between">
            <h2 className="text-xs font-semibold uppercase tracking-[0.06em] text-ink-3">Fields</h2>
            <span className="text-xs text-ink-3">Drag to reorder</span>
          </div>
          <DndContext sensors={sensors} collisionDetection={closestCenter} onDragEnd={onDragEnd}>
            <SortableContext items={fields.map((f) => f._id)} strategy={verticalListSortingStrategy}>
              <ul className="card divide-y divide-line/[0.06] overflow-hidden">
                {fields.map((f, i) => (
                  <SortableField
                    key={f._id}
                    field={f}
                    open={openId === f._id}
                    onToggle={() => setOpenId(openId === f._id ? null : f._id)}
                    onChange={(nf) => setFields(fields.map((x, j) => (j === i ? nf : x)))}
                    onRemove={() => setFields(fields.filter((_, j) => j !== i))}
                  />
                ))}
              </ul>
            </SortableContext>
          </DndContext>
          <AddFieldMenu onAdd={(t) => { const nf = newField(t, fields); setFields([...fields, nf]); setOpenId(nf._id); }}>
            <Button variant="secondary" className="mt-3"><Plus /> Add field</Button>
          </AddFieldMenu>
        </section>
      </div>

      <div className="pointer-events-none fixed inset-x-0 bottom-4 z-20 flex justify-center px-4 lg:pl-[268px]">
        <div className="glass pointer-events-auto flex w-full max-w-[520px] items-center gap-3 rounded-full py-1.5 pl-5 pr-1.5 animate-rise">
          <span className={cn('flex-1 text-sm', dirty ? 'text-ink' : 'text-ink-3')}>
            {isNew ? `${fields.length} field${fields.length === 1 ? '' : 's'}` : dirty ? 'Unsaved changes' : 'No changes'}
          </span>
          <Button variant="primary" className="rounded-full" onClick={() => save.mutate()} loading={save.isPending} disabled={!dirty || !name.trim() || !fields.length || (isNew && id.length < 1)}>
            {isNew ? 'Create content type' : 'Save changes'}
          </Button>
        </div>
      </div>

      {!isNew && (
        <ConfirmDialog
          open={confirmDelete}
          onOpenChange={setConfirmDelete}
          danger
          title={`Delete “${existing.name}”?`}
          description={`This permanently deletes the content type and all ${existing.entryCount ?? 'its'} items in it. Your website will stop showing them.`}
          confirmLabel="Delete forever"
          typeToConfirm={existing.id}
          loading={remove.isPending}
          onConfirm={() => remove.mutate()}
        />
      )}
      <ConfirmDialog
        open={blocker.state === 'blocked'}
        onOpenChange={(o) => { if (!o) blocker.reset?.(); }}
        title="Leave without saving?"
        description="Your changes to this content type will be lost."
        confirmLabel="Leave"
        danger
        onConfirm={() => blocker.proceed?.()}
      />
    </div>
  );
}

/* ------------------- Read-only view for imported models ------------------- */

/** Nested or block-based models are set up from code; the visual editor can't edit them safely. */
function isAdvanced(fields: Field[], depth = 0): boolean {
  return fields.some((f) => ADVANCED_FIELD_TYPES.has(f.type)
    || (f.type === 'list' && (depth > 0 || isAdvanced(f.fields ?? [], depth + 1))));
}

function FieldTree({ fields }: { fields: Field[] }) {
  return (
    <ul className="space-y-1">
      {fields.map((f) => (
        <li key={f.key}>
          <div className="flex items-center gap-2 text-sm">
            <span className="text-ink-3 [&_svg]:size-3.5">{FIELD_TYPE_META[f.type]?.icon}</span>
            <span className="font-medium">{f.label}</span>
            <span className="text-xs text-ink-3">{FIELD_TYPE_META[f.type]?.label ?? f.type}{f.required ? ' · required' : ''}</span>
          </div>
          {f.fields?.length ? <div className="ml-[7px] mt-1 border-l border-line/10 pl-4"><FieldTree fields={f.fields} /></div> : null}
          {f.variants?.length ? (
            <div className="ml-[7px] mt-1 space-y-2 border-l border-line/10 pl-4">
              {f.variants.map((v) => (
                <div key={v.key}>
                  <p className="text-xs font-medium uppercase tracking-wide text-ink-3">{v.label}</p>
                  <div className="mt-1"><FieldTree fields={v.fields} /></div>
                </div>
              ))}
            </div>
          ) : null}
        </li>
      ))}
    </ul>
  );
}

function AdvancedTypeView({ type }: { type: ContentType }) {
  const { siteId } = useSiteContext();
  return (
    <div className="animate-fade-in">
      <Link to={`/s/${siteId}/schema`} className="mb-3 inline-flex items-center gap-1 text-sm text-ink-3 hover:text-ink">← Content model</Link>
      <h1 className="text-xl font-semibold tracking-tight">{type.name}</h1>
      <p className="mt-1 max-w-[60ch] text-sm text-ink-2">
        This content type matches your website’s code exactly, so only your developer can change its structure.
        Editing its content works as usual.
      </p>
      <div className="card mt-5 max-w-[760px] p-5"><FieldTree fields={type.fields} /></div>
      <Link to={`/s/${siteId}/c/${type.id}`} className="mt-4 inline-block"><Button variant="secondary">Edit content</Button></Link>
    </div>
  );
}
