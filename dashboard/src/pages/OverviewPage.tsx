import { ArrowRight, Check, FileText, Rows3 } from 'lucide-react';
import { Link } from 'react-router-dom';
import { useSiteContext } from '@/components/SiteLayout';
import { ButtonLink } from '@/components/ui/button';
import { PageHeader, SectionTitle, Skeleton } from '@/components/ui/misc';
import { describeEvent } from '@/lib/activity';
import { DEVELOPER_TOOLS } from '@/lib/features';
import { useActivity, useMembers, useTypes } from '@/lib/queries';
import { cn, timeAgo } from '@/lib/utils';

export function OverviewPage() {
  const { site, siteId, isOwner } = useSiteContext();
  const types = useTypes(siteId);
  const activity = useActivity(siteId, 200);
  const members = useMembers(siteId);
  const base = `/s/${siteId}`;

  const allSteps = [
    { dev: true, done: (types.data?.length ?? 0) > 0, title: 'Set up your content', body: 'Decide what your website needs — news, events, a hero banner…', href: isOwner ? `${base}/schema` : undefined },
    { done: !!activity.data?.some((e) => e.action === 'entry.publish'), title: 'Publish something', body: 'Fill in a page and press Publish. It appears on your site within seconds.', href: types.data?.[0] ? `${base}/c/${types.data[0].id}` : undefined },
    { dev: true, done: site.allowedOrigins.length > 0, title: 'Connect your website', body: 'Paste one line of code into your site — or send the snippet to your developer.', href: `${base}/connect` },
    { done: (members.data?.length ?? 0) > 1, title: 'Invite your team', body: 'Give colleagues their own login so changes are tracked by name.', href: `${base}/team` },
  ];
  const steps = allSteps.filter((s) => DEVELOPER_TOOLS || !('dev' in s));
  const remaining = steps.filter((s) => !s.done).length;
  const loaded = types.isSuccess && activity.isSuccess && members.isSuccess;

  return (
    <div className="animate-fade-in">
      <PageHeader
        eyebrow="Overview"
        title={site.name}
        description={site.allowedOrigins[0] ? (
          <a href={site.allowedOrigins[0]} target="_blank" rel="noreferrer" className="hover:text-ink hover:underline">
            {site.allowedOrigins[0].replace(/^https?:\/\//, '')}
          </a>
        ) : 'Not connected to a website yet'}
      />

      {loaded && remaining > 0 && (
        <>
          <SectionTitle aside={<span className="num text-xs text-ink-3">{steps.length - remaining} of {steps.length} done</span>}>Getting started</SectionTitle>
          <ol className="card mb-2 divide-y divide-line/[0.06]">
            {steps.map((s, i) => {
              const inner = (
                <>
                  <span className={cn('grid size-6 shrink-0 place-items-center rounded-full text-2xs font-semibold', s.done ? 'bg-ok text-white' : 'bg-ink/[0.07] text-ink-2')}>
                    {s.done ? <Check className="size-3.5" /> : i + 1}
                  </span>
                  <span className="min-w-0 flex-1">
                    <span className={cn('block text-sm font-medium', s.done && 'text-ink-3 line-through decoration-ink-3/40')}>{s.title}</span>
                    {!s.done && <span className="block text-xs text-ink-2">{s.body}</span>}
                  </span>
                  {!s.done && s.href && <ArrowRight className="size-4 text-ink-3 transition-transform group-hover:translate-x-0.5" />}
                </>
              );
              return (
                <li key={s.title}>
                  {s.href && !s.done ? (
                    <Link to={s.href} className="group flex items-center gap-3.5 px-4 py-3 hover:bg-ink/[0.025]">{inner}</Link>
                  ) : (
                    <div className="flex items-center gap-3.5 px-4 py-3">{inner}</div>
                  )}
                </li>
              );
            })}
          </ol>
        </>
      )}

      <SectionTitle>Content</SectionTitle>
      {types.isLoading ? (
        <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
          {Array.from({ length: 3 }).map((_, i) => <Skeleton key={i} className="h-[92px]" />)}
        </div>
      ) : !types.data?.length ? (
        <div className="card flex items-center justify-between gap-4 px-4 py-4 text-sm">
          <span className="text-ink-2">No content types yet.</span>
          {DEVELOPER_TOOLS && isOwner && <ButtonLink to={`${base}/schema/new`} variant="primary" size="sm">Create one</ButtonLink>}
        </div>
      ) : (
        <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
          {types.data.map((t) => (
            <Link key={t.id} to={`${base}/c/${t.id}`} className="card group flex flex-col p-4 transition-shadow hover:shadow-pop">
              <span className="flex items-center gap-2 text-ink-3 [&_svg]:size-4">
                {t.kind === 'single' ? <FileText /> : <Rows3 />}
                <span className="text-2xs font-medium uppercase tracking-wider">{t.kind === 'single' ? 'Page' : 'Collection'}</span>
              </span>
              <span className="mt-2 font-medium">{t.name}</span>
              <span className="mt-0.5 text-xs text-ink-3">
                {t.kind === 'single' ? (t.description || 'Single page') : `${t.entryCount ?? 0} ${t.entryCount === 1 ? 'item' : 'items'}`}
              </span>
            </Link>
          ))}
        </div>
      )}

      <SectionTitle aside={<Link to={`${base}/activity`} className="text-xs text-ink-2 hover:text-ink">View all</Link>}>Recent activity</SectionTitle>
      <div className="card divide-y divide-line/[0.06]">
        {activity.isLoading ? (
          <div className="p-4"><Skeleton className="h-4 w-2/3" /></div>
        ) : !activity.data?.length ? (
          <p className="px-4 py-4 text-sm text-ink-3">Nothing yet. Changes your team makes will show up here.</p>
        ) : (
          activity.data.slice(0, 8).map((e) => {
            const d = describeEvent(e, types.data, siteId);
            return (
              <div key={e.id} className="flex items-baseline gap-3 px-4 py-2.5 text-sm">
                <span className="min-w-0 flex-1 truncate">
                  <span className="font-medium">{e.actorEmail.split('@')[0]}</span>{' '}
                  {d.href ? <Link to={d.href} className="text-ink-2 hover:text-ink hover:underline">{d.text}</Link> : <span className="text-ink-2">{d.text}</span>}
                </span>
                <span className="shrink-0 text-xs text-ink-3">{timeAgo(e.at)}</span>
              </div>
            );
          })
        )}
      </div>
    </div>
  );
}
