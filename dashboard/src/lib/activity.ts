import { DEVELOPER_TOOLS } from './features';
import type { AuditEvent, ContentType } from './types';

/** Turns an audit event into a plain-English sentence fragment and an optional link. */
export function describeEvent(e: AuditEvent, types: ContentType[] | undefined, siteId: string): { text: string; href?: string } {
  const typeName = (id: string) => types?.find((t) => t.id === id)?.name ?? id;
  const [typeId = '', entryId] = e.target.split('/');
  const entryHref = entryId ? `/s/${siteId}/c/${typeId}${typeId === entryId ? '' : `/${entryId}`}` : undefined;

  switch (e.action) {
    case 'site.create': return { text: 'created this website' };
    case 'site.update': return { text: 'updated website settings', href: `/s/${siteId}/settings` };
    case 'member.add': return { text: `invited ${e.target} as ${String(e.meta?.role ?? 'editor')}`, href: `/s/${siteId}/team` };
    case 'member.role': return { text: `made ${e.target} ${String(e.meta?.role ?? '')}`, href: `/s/${siteId}/team` };
    case 'member.remove': return { text: `removed ${e.target}`, href: `/s/${siteId}/team` };
    case 'type.create': return { text: `created the “${typeName(e.target)}” content type`, href: DEVELOPER_TOOLS ? `/s/${siteId}/schema/${e.target}` : undefined };
    case 'type.update': return { text: `changed the “${typeName(e.target)}” content type`, href: DEVELOPER_TOOLS ? `/s/${siteId}/schema/${e.target}` : undefined };
    case 'type.delete': return { text: `deleted the “${e.target}” content type` };
    case 'entry.create': return { text: `added to ${typeName(typeId)}`, href: entryHref };
    case 'entry.save': return { text: `saved a draft in ${typeName(typeId)}`, href: entryHref };
    case 'entry.publish': return { text: `published in ${typeName(typeId)}`, href: entryHref };
    case 'entry.unpublish': return { text: `unpublished from ${typeName(typeId)}`, href: entryHref };
    case 'entry.delete': return { text: `deleted an item from ${typeName(typeId)}` };
    case 'entry.reorder': return { text: `reordered ${typeName(e.target)}`, href: `/s/${siteId}/c/${e.target}` };
    case 'entry.restore': return { text: `restored an earlier version in ${typeName(typeId)}`, href: entryHref };
    case 'media.upload': return { text: `uploaded ${e.target}`, href: `/s/${siteId}/media` };
    case 'media.delete': return { text: `deleted ${e.target}`, href: `/s/${siteId}/media` };
    default: return { text: `${e.action} ${e.target}` };
  }
}
