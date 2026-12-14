import { Blocks, ChevronRight, FileText, Plus, Rows3 } from 'lucide-react';
import { Link } from 'react-router-dom';
import { useSiteContext } from '@/components/SiteLayout';
import { ButtonLink } from '@/components/ui/button';
import { Badge, EmptyState, ErrorState, LoadingRows, PageHeader } from '@/components/ui/misc';
import { errorMessage } from '@/lib/api';
import { useTypes } from '@/lib/queries';

export function OwnerOnly() {
  return <EmptyState title="Owners only" description="Ask a site owner if you need changes here." />;
}

export function SchemaPage() {
  const { siteId, isOwner } = useSiteContext();
  const types = useTypes(siteId);
  if (!isOwner) return <OwnerOnly />;

  return (
    <div className="animate-fade-in">
      <PageHeader
        eyebrow="Developer"
        title="Content model"
        description="Decide what content this website has. Each type becomes a section editors can fill in."
        actions={<ButtonLink to={`/s/${siteId}/schema/new`} variant="primary"><Plus /> New content type</ButtonLink>}
      />
      {types.isLoading ? <LoadingRows /> : types.isError ? (
        <ErrorState message={errorMessage(types.error)} onRetry={() => void types.refetch()} />
      ) : !types.data?.length ? (
        <EmptyState
          icon={<Blocks />}
          title="No content types yet"
          description="Start with something like “News” (a collection) or “Homepage banner” (a single page)."
          action={<ButtonLink to={`/s/${siteId}/schema/new`} variant="primary"><Plus /> New content type</ButtonLink>}
        />
      ) : (
        <ul className="card divide-y divide-line/[0.06] overflow-hidden">
          {types.data.map((t) => (
            <li key={t.id}>
              <Link to={`/s/${siteId}/schema/${t.id}`} className="group flex items-center gap-3.5 px-4 py-3 hover:bg-ink/[0.025]">
                <span className="grid size-8 place-items-center rounded-md bg-sunken text-ink-3 [&_svg]:size-4">
                  {t.kind === 'single' ? <FileText /> : <Rows3 />}
                </span>
                <span className="min-w-0 flex-1">
                  <span className="block font-medium">{t.name}</span>
                  <span className="block truncate font-mono text-2xs text-ink-3">{t.id}</span>
                </span>
                <Badge>{t.fields.length} fields</Badge>
                <Badge>{t.kind === 'single' ? 'Single page' : `${t.entryCount ?? 0} items`}</Badge>
                <ChevronRight className="size-4 text-ink-3" />
              </Link>
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}
