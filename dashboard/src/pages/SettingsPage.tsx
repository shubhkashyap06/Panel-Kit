import { useMutation, useQueryClient } from '@tanstack/react-query';
import { Plus, X } from 'lucide-react';
import { useState, type FormEvent } from 'react';
import { useNavigate } from 'react-router-dom';
import { toast } from 'sonner';
import { useSiteContext } from '@/components/SiteLayout';
import { Button } from '@/components/ui/button';
import { ConfirmDialog } from '@/components/ui/dialog';
import { FormField, Input } from '@/components/ui/input';
import { PageHeader } from '@/components/ui/misc';
import { api, errorMessage } from '@/lib/api';
import { qk } from '@/lib/queries';
import type { Site } from '@/lib/types';
import { OwnerOnly } from './SchemaPage';

function Section({ title, description, children, danger }: { title: string; description: string; children: React.ReactNode; danger?: boolean }) {
  return (
    <section className="grid gap-4 border-t border-line/[0.07] py-7 first:border-0 first:pt-0 md:grid-cols-[240px_1fr]">
      <div>
        <h2 className={danger ? 'text-sm font-semibold text-danger' : 'text-sm font-semibold'}>{title}</h2>
        <p className="mt-1 text-xs text-ink-2">{description}</p>
      </div>
      <div className="card p-5">{children}</div>
    </section>
  );
}

function normaliseOrigin(input: string): string | null {
  const v = input.trim();
  if (v === '*') return '*';
  try {
    const u = new URL(/^https?:\/\//.test(v) ? v : `https://${v}`);
    return u.origin;
  } catch {
    return null;
  }
}

/**
 * For websites built ahead of time (e.g. Next.js on Vercel): a deploy hook the API
 * calls after publishing so the site rebuilds with the new content. The URL is a
 * secret, so it can be replaced or removed here but never shown again.
 */
function RebuildSection({ site, siteId }: { site: Site; siteId: string }) {
  const qc = useQueryClient();
  const [hook, setHook] = useState('');
  const rebuild = site.rebuild;

  const save = useMutation({
    mutationFn: (deployHook: string | null) => api.patch<{ data: Site }>(`/sites/${siteId}`, { deployHook }),
    onSuccess: ({ data }, deployHook) => {
      qc.setQueryData(qk.site(siteId), data);
      setHook('');
      toast.success(deployHook ? 'Update hook saved' : 'Update hook removed');
    },
    onError: (e) => toast.error(errorMessage(e)),
  });

  const run = useMutation({
    mutationFn: () => api.post(`/sites/${siteId}/rebuild`),
    onSuccess: () => {
      void qc.invalidateQueries({ queryKey: qk.site(siteId) });
      toast.success('Your website is updating', { description: 'Changes appear in about a minute.' });
    },
    onError: (e) => toast.error(errorMessage(e)),
  });

  return (
    <Section
      title="Website updates"
      description="For websites that are built ahead of time. After you publish, PanelKit asks your host to rebuild the site with the new content."
    >
      {rebuild?.configured ? (
        <div className="mb-4 flex flex-wrap items-center gap-3 rounded-md bg-sunken px-3 py-2.5 text-sm">
          <span className="size-2 rounded-full bg-accent" aria-hidden />
          <span className="min-w-0 flex-1">
            Connected{rebuild.host ? <> to <span className="font-mono text-xs">{rebuild.host}</span></> : null}
            {rebuild.lastAt && <span className="text-ink-3"> · last update {new Date(rebuild.lastAt).toLocaleString()}</span>}
          </span>
          <Button size="sm" onClick={() => run.mutate()} loading={run.isPending}>Update website now</Button>
          <Button size="sm" variant="danger-ghost" onClick={() => save.mutate(null)} loading={save.isPending && save.variables === null}>Remove</Button>
        </div>
      ) : (
        <p className="mb-4 text-sm text-ink-2">Not connected. Content changes reach your site only when it next rebuilds.</p>
      )}
      <form onSubmit={(e) => { e.preventDefault(); if (hook.trim()) save.mutate(hook.trim()); }} className="flex gap-2">
        <div className="flex-1">
          <FormField label={rebuild?.configured ? 'Replace hook URL' : 'Deploy hook URL'} help="In Vercel: Project → Settings → Git → Deploy Hooks. Kept secret; never shown again.">
            {(id) => <Input id={id} type="password" autoComplete="off" value={hook} onChange={(e) => setHook(e.target.value)} placeholder="https://api.vercel.com/v1/integrations/deploy/…" />}
          </FormField>
        </div>
        <Button type="submit" className="mt-[22px]" disabled={!hook.trim()} loading={save.isPending && !!save.variables}>Save</Button>
      </form>
    </Section>
  );
}

export function SettingsPage() {
  const { site, siteId, isOwner } = useSiteContext();
  const qc = useQueryClient();
  const navigate = useNavigate();
  const [name, setName] = useState(site.name);
  const [origins, setOrigins] = useState<string[]>(site.allowedOrigins);
  const [newOrigin, setNewOrigin] = useState('');
  const [originErr, setOriginErr] = useState('');
  const [confirmDelete, setConfirmDelete] = useState(false);

  const update = useMutation({
    mutationFn: (patch: Partial<Pick<Site, 'name' | 'allowedOrigins'>>) => api.patch<{ data: Site }>(`/sites/${siteId}`, patch),
    onSuccess: ({ data }) => {
      qc.setQueryData(qk.site(siteId), data);
      void qc.invalidateQueries({ queryKey: qk.sites });
      toast.success('Settings saved');
    },
    onError: (e) => toast.error(errorMessage(e)),
  });

  const remove = useMutation({
    mutationFn: () => api.del(`/sites/${siteId}`, { confirm: siteId }),
    onSuccess: async () => {
      await qc.invalidateQueries({ queryKey: qk.sites });
      toast.success(`${site.name} was deleted`);
      navigate('/', { replace: true });
    },
    onError: (e) => toast.error(errorMessage(e)),
  });

  if (!isOwner) return <OwnerOnly />;

  function addOrigin(e: FormEvent) {
    e.preventDefault();
    const o = normaliseOrigin(newOrigin);
    if (!o) { setOriginErr('Enter an address like https://www.example.com'); return; }
    if (origins.includes(o)) { setOriginErr('Already added'); return; }
    setOrigins([...origins, o]);
    setNewOrigin('');
    setOriginErr('');
  }

  const originsChanged = JSON.stringify(origins) !== JSON.stringify(site.allowedOrigins);

  return (
    <div className="animate-fade-in">
      <PageHeader title="Settings" />

      <Section title="General" description="How this website appears in the dashboard.">
        <form onSubmit={(e) => { e.preventDefault(); update.mutate({ name }); }} className="space-y-4">
          <FormField label="Website name">
            {(id) => <Input id={id} value={name} onChange={(e) => setName(e.target.value)} maxLength={80} />}
          </FormField>
          <FormField label="Site ID" help="Used by your website’s code. Fixed.">
            {(id) => <Input id={id} value={siteId} disabled className="font-mono" />}
          </FormField>
          <Button type="submit" variant="primary" disabled={!name.trim() || name === site.name} loading={update.isPending && update.variables?.name !== undefined}>
            Save
          </Button>
        </form>
      </Section>

      <Section
        title="Allowed websites"
        description="Only pages on these addresses can load content in a browser. Add every domain your site uses, including www and staging."
      >
        <ul className="mb-3 space-y-1.5">
          {origins.map((o) => (
            <li key={o} className="flex items-center gap-2 rounded-md bg-sunken py-1 pl-3 pr-1 text-sm">
              <span className="min-w-0 flex-1 truncate font-mono text-xs">{o === '*' ? '* (any website — not recommended)' : o}</span>
              <Button size="icon-sm" variant="ghost" aria-label={`Remove ${o}`} onClick={() => setOrigins(origins.filter((x) => x !== o))}><X /></Button>
            </li>
          ))}
          {!origins.length && <li className="text-sm text-ink-3">None yet — content won’t load in browsers.</li>}
        </ul>
        <form onSubmit={addOrigin} className="flex gap-2">
          <div className="flex-1">
            <Input value={newOrigin} onChange={(e) => { setNewOrigin(e.target.value); setOriginErr(''); }} placeholder="https://www.example.com" aria-invalid={!!originErr} />
            {originErr && <p className="mt-1 text-xs text-danger">{originErr}</p>}
          </div>
          <Button type="submit"><Plus /> Add</Button>
        </form>
        <div className="mt-4 flex justify-end gap-2">
          {originsChanged && <Button variant="ghost" onClick={() => setOrigins(site.allowedOrigins)}>Reset</Button>}
          <Button variant="primary" disabled={!originsChanged} loading={update.isPending && update.variables?.allowedOrigins !== undefined} onClick={() => update.mutate({ allowedOrigins: origins })}>
            Save addresses
          </Button>
        </div>
      </Section>

      <RebuildSection site={site} siteId={siteId} />

      <Section title="Delete website" description="Permanently removes all content, media and team access for this website." danger>
        <p className="mb-4 text-sm text-ink-2">Your live website will stop showing managed content immediately. This can’t be undone.</p>
        <Button variant="danger" onClick={() => setConfirmDelete(true)}>Delete {site.name}</Button>
      </Section>

      <ConfirmDialog
        open={confirmDelete}
        onOpenChange={setConfirmDelete}
        danger
        title={`Delete ${site.name}?`}
        description="All content, media files and team access will be permanently deleted."
        confirmLabel="Delete website"
        typeToConfirm={siteId}
        loading={remove.isPending}
        onConfirm={() => remove.mutate()}
      />
    </div>
  );
}
