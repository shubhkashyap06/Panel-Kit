import { Activity } from 'lucide-react';
import { Link } from 'react-router-dom';
import { useSiteContext } from '@/components/SiteLayout';
import { EmptyState, ErrorState, LoadingRows, PageHeader, SectionTitle } from '@/components/ui/misc';
import { describeEvent } from '@/lib/activity';
import { errorMessage } from '@/lib/api';
import { useActivity, useTypes } from '@/lib/queries';
import type { AuditEvent } from '@/lib/types';
import { fullDate } from '@/lib/utils';

function dayLabel(iso: string) {
  const d = new Date(iso);
  const today = new Date();
  const yesterday = new Date(Date.now() - 86_400_000);
  if (d.toDateString() === today.toDateString()) return 'Today';
  if (d.toDateString() === yesterday.toDateString()) return 'Yesterday';
  return d.toLocaleDateString(undefined, { weekday: 'long', day: 'numeric', month: 'long' });
}

export function ActivityPage() {
  const { siteId } = useSiteContext();
  const activity = useActivity(siteId, 200);
  const types = useTypes(siteId);

  const groups = new Map<string, AuditEvent[]>();
  for (const e of activity.data ?? []) {
    const k = dayLabel(e.at);
    groups.set(k, [...(groups.get(k) ?? []), e]);
  }

  return (
    <div className="animate-fade-in">
      <PageHeader title="Activity" description="A record of every change made to this website, and who made it." />
      {activity.isLoading ? <LoadingRows rows={6} /> : activity.isError ? (
        <ErrorState message={errorMessage(activity.error)} onRetry={() => void activity.refetch()} />
      ) : !activity.data?.length ? (
        <EmptyState icon={<Activity />} title="No activity yet" description="Changes will appear here as your team works." />
      ) : (
        [...groups.entries()].map(([day, events]) => (
          <section key={day}>
            <SectionTitle>{day}</SectionTitle>
            <ul className="card divide-y divide-line/[0.06]">
              {events.map((e) => {
                const d = describeEvent(e, types.data, siteId);
                return (
                  <li key={e.id} className="flex items-baseline gap-3 px-4 py-2.5 text-sm">
                    <span className="num w-14 shrink-0 text-xs text-ink-3" title={fullDate(e.at)}>
                      {new Date(e.at).toLocaleTimeString(undefined, { hour: 'numeric', minute: '2-digit' })}
                    </span>
                    <span className="min-w-0 flex-1">
                      <span className="font-medium">{e.actorEmail}</span>{' '}
                      {d.href ? <Link className="text-ink-2 hover:text-ink hover:underline" to={d.href}>{d.text}</Link> : <span className="text-ink-2">{d.text}</span>}
                    </span>
                  </li>
                );
              })}
            </ul>
          </section>
        ))
      )}
    </div>
  );
}
