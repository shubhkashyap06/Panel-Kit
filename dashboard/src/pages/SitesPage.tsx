import { useMutation, useQueryClient } from '@tanstack/react-query';
import { ArrowRight, Globe, Plus } from 'lucide-react';
import { useEffect, useState, type FormEvent } from 'react';
import { Link, Navigate, useNavigate, useSearchParams } from 'react-router-dom';
import { toast } from 'sonner';
import { Logo } from '@/components/Logo';
import { UserMenu } from '@/components/UserMenu';
import { Button } from '@/components/ui/button';
import { Dialog, DialogClose, DialogContent } from '@/components/ui/dialog';
import { FormField, Input } from '@/components/ui/input';
import { Badge, EmptyState, ErrorState, LoadingRows, PageHeader } from '@/components/ui/misc';
import { api, ApiError, errorMessage } from '@/lib/api';
import { qk, useMe, useSites, useStarters } from '@/lib/queries';
import type { Site } from '@/lib/types';
import { cn, slugify } from '@/lib/utils';

function NewSiteDialog({ open, onOpenChange }: { open: boolean; onOpenChange: (o: boolean) => void }) {
  const qc = useQueryClient();
  const navigate = useNavigate();
  const starters = useStarters();
  const [name, setName] = useState('');
  const [id, setId] = useState('');
  const [idTouched, setIdTouched] = useState(false);
  const [url, setUrl] = useState('');
  const [starter, setStarter] = useState('blank');
  const [fieldErr, setFieldErr] = useState<Record<string, string>>({});

  useEffect(() => { if (!idTouched) setId(slugify(name)); }, [name, idTouched]);

  const create = useMutation({
    mutationFn: () => {
      let origins: string[] = [];
      if (url.trim()) {
        const withProto = /^https?:\/\//.test(url.trim()) ? url.trim() : `https://${url.trim()}`;
        try { origins = [new URL(withProto).origin]; } catch { throw new ApiError(400, 'Enter a valid website address'); }
      }
      return api.post<{ data: Site }>('/sites', { id, name, allowedOrigins: origins, starter });
    },
    onSuccess: async ({ data }) => {
      await qc.invalidateQueries({ queryKey: qk.sites });
      toast.success(`${data.name} is ready`);
      onOpenChange(false);
      navigate(`/s/${data.id}`);
    },
    onError: (err) => {
      if (err instanceof ApiError && /site id|taken/i.test(err.message)) setFieldErr({ id: err.message });
      else if (/website address/i.test(errorMessage(err))) setFieldErr({ url: errorMessage(err) });
      else toast.error(errorMessage(err));
    },
  });

  function submit(e: FormEvent) {
    e.preventDefault();
    setFieldErr({});
    create.mutate();
  }

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent
        size="lg"
        title="Add a website"
        description="Each website gets its own content, team and settings."
        footer={
          <>
            <DialogClose asChild><Button variant="ghost">Cancel</Button></DialogClose>
            <Button variant="primary" type="submit" form="new-site" loading={create.isPending} disabled={!name.trim() || id.length < 3}>
              Create website
            </Button>
          </>
        }
      >
        <form id="new-site" onSubmit={submit} className="space-y-5">
          <div className="grid gap-4 sm:grid-cols-2">
            <FormField label="Website name" required>
              {(fid) => <Input id={fid} autoFocus placeholder="Greenfield School" value={name} onChange={(e) => setName(e.target.value)} />}
            </FormField>
            <FormField label="Site ID" help="Used in code. Can’t be changed later." error={fieldErr.id}>
              {(fid) => (
                <Input
                  id={fid}
                  className="font-mono"
                  value={id}
                  onChange={(e) => { setIdTouched(true); setId(slugify(e.target.value)); }}
                  aria-invalid={!!fieldErr.id}
                />
              )}
            </FormField>
          </div>
          <FormField label="Website address" help="Only this site’s pages will be allowed to load its content. You can add more later." error={fieldErr.url}>
            {(fid) => <Input id={fid} placeholder="https://www.example.com" value={url} onChange={(e) => setUrl(e.target.value)} />}
          </FormField>
          <div>
            <div className="mb-2 text-sm font-medium">Start from</div>
            <div className="grid gap-2 sm:grid-cols-3" role="radiogroup">
              {(starters.data ?? [{ id: 'blank', label: 'Blank', types: [] }]).map((s) => (
                <button
                  key={s.id}
                  type="button"
                  role="radio"
                  aria-checked={starter === s.id}
                  onClick={() => setStarter(s.id)}
                  className={cn(
                    'rounded-lg bg-surface p-3 text-left shadow-card transition-shadow',
                    starter === s.id && 'shadow-[0_0_0_1.5px_hsl(var(--accent)),0_0_0_5px_hsl(var(--accent)/0.12)]',
                  )}
                >
                  <div className="text-sm font-medium">{s.label}</div>
                  <div className="mt-1 line-clamp-2 text-xs text-ink-3">
                    {s.types.length ? s.types.join(', ') : 'Define your own content types'}
                  </div>
                </button>
              ))}
            </div>
          </div>
        </form>
      </DialogContent>
    </Dialog>
  );
}

export function SitesPage() {
  const sites = useSites();
  const me = useMe();
  const [params, setParams] = useSearchParams();
  const [open, setOpen] = useState(params.get('new') === '1');

  useEffect(() => {
    if (params.get('new')) setParams({}, { replace: true });
  }, [params, setParams]);

  // A client with a single site goes straight to it.
  if (sites.data?.length === 1 && me.data && !me.data.canCreateSites) {
    return <Navigate to={`/s/${sites.data[0]!.id}`} replace />;
  }

  return (
    <div className="min-h-full">
      <header className="glass sticky top-0 z-20">
        <div className="mx-auto flex h-14 max-w-4xl items-center justify-between px-5">
          <Logo />
          <div className="w-56"><UserMenu /></div>
        </div>
      </header>

      <main className="mx-auto max-w-4xl px-5 py-10">
        <PageHeader
          title="Websites"
          description="Choose a website to manage its content."
          actions={me.data?.canCreateSites && (
            <Button variant="primary" onClick={() => setOpen(true)}><Plus /> Add website</Button>
          )}
        />

        {sites.isLoading ? (
          <LoadingRows rows={3} />
        ) : sites.isError ? (
          <ErrorState message={errorMessage(sites.error)} onRetry={() => void sites.refetch()} />
        ) : !sites.data?.length ? (
          <EmptyState
            icon={<Globe />}
            title="No websites yet"
            description={me.data?.canCreateSites
              ? 'Add your first website to start managing its content.'
              : 'You haven’t been added to a website yet. Ask the site owner to invite you.'}
            action={me.data?.canCreateSites && <Button variant="primary" onClick={() => setOpen(true)}><Plus /> Add website</Button>}
          />
        ) : (
          <ul className="card divide-y divide-line/[0.06] overflow-hidden">
            {sites.data.map((s) => (
              <li key={s.id}>
                <Link to={`/s/${s.id}`} className="group flex items-center gap-4 px-4 py-3.5 transition-colors hover:bg-ink/[0.025]">
                  <span className="grid size-9 shrink-0 place-items-center rounded-lg bg-sunken font-display text-sm font-semibold text-ink-2">
                    {s.name.slice(0, 1).toUpperCase()}
                  </span>
                  <span className="min-w-0 flex-1">
                    <span className="block truncate font-medium">{s.name}</span>
                    <span className="block truncate text-xs text-ink-3">
                      {s.allowedOrigins[0]?.replace(/^https?:\/\//, '') ?? <span className="font-mono">{s.id}</span>}
                    </span>
                  </span>
                  <Badge className="capitalize">{s.role}</Badge>
                  <ArrowRight className="size-4 text-ink-3 transition-transform group-hover:translate-x-0.5" />
                </Link>
              </li>
            ))}
          </ul>
        )}
      </main>

      <NewSiteDialog open={open} onOpenChange={setOpen} />
    </div>
  );
}
