import {
  Activity, AppWindow, Blocks, Check, ChevronsUpDown, FileText, Globe, Home, Image, LayoutGrid, Menu as MenuIcon, Plug, Plus, Rows3, Settings, Users, X,
} from 'lucide-react';
import { useEffect, useState, type ReactNode } from 'react';
import { DEVELOPER_TOOLS } from '@/lib/features';
import { NavLink, Outlet, useLocation, useNavigate, useOutletContext, useParams } from 'react-router-dom';
import { errorMessage } from '@/lib/api';
import { useMe, useSite, useSites, useTypes } from '@/lib/queries';
import type { Site } from '@/lib/types';
import { cn } from '@/lib/utils';
import { LogoMark } from './Logo';
import { UserMenu } from './UserMenu';
import { ErrorState, Skeleton } from './ui/misc';
import { Menu, MenuContent, MenuItem, MenuLabel, MenuSeparator, MenuTrigger } from './ui/menu';

export interface SiteContext {
  site: Site;
  siteId: string;
  isOwner: boolean;
}

export function useSiteContext() {
  return useOutletContext<SiteContext>();
}

function NavItem({ to, icon, children, end, count }: { to: string; icon: ReactNode; children: ReactNode; end?: boolean; count?: number }) {
  return (
    <NavLink
      to={to}
      end={end}
      className={({ isActive }) =>
        cn(
          'group flex h-8 items-center gap-2.5 rounded-md px-2 text-sm transition-colors [&_svg]:size-4 [&_svg]:shrink-0',
          isActive ? 'bg-ink/[0.07] font-medium text-ink [&_svg]:text-ink' : 'text-ink-2 hover:bg-ink/[0.04] hover:text-ink [&_svg]:text-ink-3',
        )
      }
    >
      {icon}
      <span className="min-w-0 flex-1 truncate">{children}</span>
      {count !== undefined && <span className="num text-2xs text-ink-3">{count}</span>}
    </NavLink>
  );
}

function NavGroup({ label, children }: { label: string; children: ReactNode }) {
  return (
    <div className="mt-5">
      <div className="mb-1 px-2 text-2xs font-semibold uppercase tracking-[0.07em] text-ink-3">{label}</div>
      <div className="space-y-px">{children}</div>
    </div>
  );
}

function SiteSwitcher({ site }: { site: Site }) {
  const { data: sites } = useSites();
  const { data: me } = useMe();
  const navigate = useNavigate();
  return (
    <Menu>
      <MenuTrigger className="flex w-full items-center gap-2.5 rounded-lg p-1.5 text-left outline-none hover:bg-ink/[0.05] data-[state=open]:bg-ink/[0.06]">
        <LogoMark className="size-7" />
        <span className="min-w-0 flex-1">
          <span className="block truncate text-sm font-semibold leading-tight">{site.name}</span>
          <span className="block truncate font-mono text-2xs text-ink-3">{site.id}</span>
        </span>
        <ChevronsUpDown className="size-3.5 text-ink-3" />
      </MenuTrigger>
      <MenuContent className="w-[236px]">
        <MenuLabel>Websites</MenuLabel>
        {sites?.map((s) => (
          <MenuItem key={s.id} onSelect={() => navigate(`/s/${s.id}`)} icon={<Globe />}>
            <span className="flex-1 truncate">{s.name}</span>
            {s.id === site.id && <Check className="!text-ink" />}
          </MenuItem>
        ))}
        <MenuSeparator />
        <MenuItem icon={<LayoutGrid />} onSelect={() => navigate('/')}>All websites</MenuItem>
        {me?.canCreateSites && <MenuItem icon={<Plus />} onSelect={() => navigate('/?new=1')}>Add website</MenuItem>}
      </MenuContent>
    </Menu>
  );
}

export function SiteLayout() {
  const { siteId = '' } = useParams();
  const site = useSite(siteId);
  const types = useTypes(siteId);
  const loc = useLocation();
  const [mobileOpen, setMobileOpen] = useState(false);

  useEffect(() => setMobileOpen(false), [loc.pathname]);

  if (site.isError) {
    return (
      <div className="mx-auto max-w-md px-6 py-24">
        <ErrorState message={errorMessage(site.error)} onRetry={() => void site.refetch()} />
      </div>
    );
  }

  const isOwner = site.data?.role === 'owner';
  const base = `/s/${siteId}`;
  const collections = types.data?.filter((t) => t.kind === 'collection') ?? [];
  const singles = types.data?.filter((t) => t.kind === 'single') ?? [];

  const sidebar = (
    <nav className="flex h-full flex-col p-2.5" aria-label="Main">
      {site.data ? <SiteSwitcher site={site.data} /> : <Skeleton className="h-10" />}

      <div className="mt-3 min-h-0 flex-1 overflow-y-auto pr-0.5">
        <div className="space-y-px">
          <NavItem to={base} end icon={<Home />}>Overview</NavItem>
          <NavItem to={`${base}/live`} icon={<AppWindow />}>Live site</NavItem>
        </div>

        <NavGroup label="Pages">
          {types.isLoading && <Skeleton className="mx-2 h-4 w-2/3" />}
          {singles.map((t) => <NavItem key={t.id} to={`${base}/c/${t.id}`} icon={<FileText />}>{t.name}</NavItem>)}
          {!types.isLoading && !singles.length && <p className="px-2 text-xs text-ink-3">No single pages</p>}
        </NavGroup>

        <NavGroup label="Collections">
          {collections.map((t) => (
            <NavItem key={t.id} to={`${base}/c/${t.id}`} icon={<Rows3 />} count={t.entryCount}>{t.name}</NavItem>
          ))}
          {!types.isLoading && !collections.length && <p className="px-2 text-xs text-ink-3">No collections</p>}
        </NavGroup>

        <NavGroup label="Library">
          <NavItem to={`${base}/media`} icon={<Image />}>Media</NavItem>
          <NavItem to={`${base}/team`} icon={<Users />}>Team</NavItem>
          <NavItem to={`${base}/activity`} icon={<Activity />}>Activity</NavItem>
          {!DEVELOPER_TOOLS && isOwner && <NavItem to={`${base}/settings`} icon={<Settings />}>Settings</NavItem>}
        </NavGroup>

        {DEVELOPER_TOOLS && (
          <NavGroup label="Developer">
            <NavItem to={`${base}/connect`} icon={<Plug />}>Connect website</NavItem>
            {isOwner && <NavItem to={`${base}/schema`} icon={<Blocks />}>Content model</NavItem>}
            {isOwner && <NavItem to={`${base}/settings`} icon={<Settings />}>Settings</NavItem>}
          </NavGroup>
        )}
      </div>

      <div className="mt-2 border-t border-line/[0.07] pt-2">
        <UserMenu />
      </div>
    </nav>
  );

  return (
    <div className="min-h-full">
      {/* Desktop: floating glass sidebar */}
      <aside className="glass fixed inset-y-2.5 left-2.5 z-30 hidden w-[248px] rounded-xl lg:block">{sidebar}</aside>

      {/* Mobile: top bar + drawer */}
      <div className="glass sticky top-0 z-30 flex h-12 items-center gap-2 px-3 lg:hidden">
        <button className="grid size-8 place-items-center rounded-md hover:bg-ink/[0.06]" onClick={() => setMobileOpen(true)} aria-label="Open menu">
          <MenuIcon className="size-4" />
        </button>
        <span className="truncate text-sm font-semibold">{site.data?.name}</span>
      </div>
      {mobileOpen && (
        <div className="fixed inset-0 z-40 lg:hidden">
          <div className="absolute inset-0 bg-black/30 animate-fade-in" onClick={() => setMobileOpen(false)} />
          <aside className="glass absolute inset-y-2 left-2 w-[272px] rounded-xl animate-rise">
            <button className="absolute right-2 top-2 z-10 grid size-7 place-items-center rounded-md hover:bg-ink/[0.06]" onClick={() => setMobileOpen(false)} aria-label="Close menu">
              <X className="size-4" />
            </button>
            {sidebar}
          </aside>
        </div>
      )}

      <main className="lg:pl-[268px]">
        {/* The live editor uses the full width; every other page sits in a readable column. */}
        {/* Trailing slash allowed: sites that host the dashboard on a sub-path often add one. */}
        <div className={/\/live\/?$/.test(loc.pathname) ? "w-full" : "mx-auto w-full max-w-[1060px] px-5 pb-28 pt-8 sm:px-8 lg:pt-10"}>
          {site.data ? (
            <Outlet context={{ site: site.data, siteId, isOwner } satisfies SiteContext} />
          ) : (
            <div className="space-y-3">
              <Skeleton className="h-8 w-48" />
              <Skeleton className="h-4 w-80" />
              <Skeleton className="mt-6 h-40" />
            </div>
          )}
        </div>
      </main>
    </div>
  );
}
