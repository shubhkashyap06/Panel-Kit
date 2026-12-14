import { useQuery } from '@tanstack/react-query';
import { api } from './api';
import type {
  AuditEvent, ContentType, Entry, EntryVersion, Me, Media, Member, Site, Starter,
} from './types';

type Wrapped<T> = { data: T };
const unwrap = <T>(p: Promise<Wrapped<T>>) => p.then((r) => r.data);

export const qk = {
  me: ['me'] as const,
  sites: ['sites'] as const,
  site: (s: string) => ['site', s] as const,
  types: (s: string) => ['site', s, 'types'] as const,
  type: (s: string, t: string) => ['site', s, 'types', t] as const,
  entries: (s: string, t: string) => ['site', s, 'entries', t] as const,
  entry: (s: string, e: string) => ['site', s, 'entry', e] as const,
  versions: (s: string, e: string) => ['site', s, 'entry', e, 'versions'] as const,
  members: (s: string) => ['site', s, 'members'] as const,
  media: (s: string) => ['site', s, 'media'] as const,
  activity: (s: string) => ['site', s, 'activity'] as const,
};

export const useMe = () => useQuery({ queryKey: qk.me, queryFn: () => unwrap(api.get<Wrapped<Me>>('/me')) });
export const useStarters = () =>
  useQuery({ queryKey: ['starters'], queryFn: () => unwrap(api.get<Wrapped<Starter[]>>('/starters')), staleTime: Infinity });
export const useSites = () => useQuery({ queryKey: qk.sites, queryFn: () => unwrap(api.get<Wrapped<Site[]>>('/sites')) });
export const useSite = (s: string) =>
  useQuery({ queryKey: qk.site(s), queryFn: () => unwrap(api.get<Wrapped<Site>>(`/sites/${s}`)) });
export const useTypes = (s: string) =>
  useQuery({ queryKey: qk.types(s), queryFn: () => unwrap(api.get<Wrapped<ContentType[]>>(`/sites/${s}/types`)) });
export const useType = (s: string, t: string | undefined) =>
  useQuery({
    queryKey: qk.type(s, t ?? ''),
    queryFn: () => unwrap(api.get<Wrapped<ContentType>>(`/sites/${s}/types/${t}`)),
    enabled: !!t,
  });
export const useEntries = (s: string, t: string) =>
  useQuery({
    queryKey: qk.entries(s, t),
    queryFn: () => api.get<{ data: Entry[]; total: number }>(`/sites/${s}/types/${t}/entries?limit=200`),
  });
export const useEntry = (s: string, e: string | undefined) =>
  useQuery({
    queryKey: qk.entry(s, e ?? ''),
    queryFn: () => unwrap(api.get<Wrapped<Entry>>(`/sites/${s}/entries/${e}`)),
    enabled: !!e,
  });
export const useVersions = (s: string, e: string, enabled: boolean) =>
  useQuery({
    queryKey: qk.versions(s, e),
    queryFn: () => unwrap(api.get<Wrapped<EntryVersion[]>>(`/sites/${s}/entries/${e}/versions`)),
    enabled,
  });
export const useMembers = (s: string) =>
  useQuery({ queryKey: qk.members(s), queryFn: () => unwrap(api.get<Wrapped<Member[]>>(`/sites/${s}/members`)) });
export const useMedia = (s: string) =>
  useQuery({ queryKey: qk.media(s), queryFn: () => unwrap(api.get<Wrapped<Media[]>>(`/sites/${s}/media`)) });
export const useActivity = (s: string, limit = 100) =>
  useQuery({
    queryKey: [...qk.activity(s), limit],
    queryFn: () => unwrap(api.get<Wrapped<AuditEvent[]>>(`/sites/${s}/activity?limit=${limit}`)),
  });
