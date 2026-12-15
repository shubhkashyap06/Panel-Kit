import type { ReactNode } from 'react';
import { createBrowserRouter, Navigate, useLocation } from 'react-router-dom';
import { SiteLayout } from './components/SiteLayout';
import { Spinner } from './components/ui/misc';
import { useAuth } from './lib/auth';
import { DEVELOPER_TOOLS } from './lib/features';
import { ActivityPage } from './pages/ActivityPage';
import { ConnectPage } from './pages/ConnectPage';
import { LivePage } from './pages/LivePage';
import { ContentTypePage } from './pages/ContentTypePage';
import { EntryEditorPage } from './pages/EntryEditorPage';
import { LoginPage } from './pages/LoginPage';
import { MediaPage } from './pages/MediaPage';
import { NotFound } from './pages/NotFound';
import { OverviewPage } from './pages/OverviewPage';
import { SchemaPage } from './pages/SchemaPage';
import { SetupPage } from './pages/SetupPage';
import { SettingsPage } from './pages/SettingsPage';
import { SitesPage } from './pages/SitesPage';
import { TeamPage } from './pages/TeamPage';
import { TypeEditorPage } from './pages/TypeEditorPage';

function RequireAuth({ children }: { children: ReactNode }) {
  const { user } = useAuth();
  const loc = useLocation();
  if (user === undefined) {
    return (
      <div className="grid h-full place-items-center text-ink-3">
        <Spinner className="size-5" />
      </div>
    );
  }
  if (!user) return <Navigate to={`/login?next=${encodeURIComponent(loc.pathname + loc.search)}`} replace />;
  return <>{children}</>;
}

/** Sub-path the dashboard is served from ("" at the root, "/gyanadmin" under a website). */
export const BASE_PATH = import.meta.env.BASE_URL.replace(/\/$/, '');

export const router = createBrowserRouter([
  { path: '/login', element: <LoginPage /> },
  { path: '/setup', element: <SetupPage /> },
  { path: '/', element: <RequireAuth><SitesPage /></RequireAuth> },
  {
    path: '/s/:siteId',
    element: <RequireAuth><SiteLayout /></RequireAuth>,
    children: [
      { index: true, element: <OverviewPage /> },
      { path: 'live', element: <LivePage /> },
      { path: 'c/:typeId', element: <ContentTypePage /> },
      { path: 'c/:typeId/:entryId', element: <EntryEditorPage /> },
      { path: 'media', element: <MediaPage /> },
      { path: 'team', element: <TeamPage /> },
      { path: 'activity', element: <ActivityPage /> },
      ...(DEVELOPER_TOOLS ? [
        { path: 'schema', element: <SchemaPage /> },
        { path: 'schema/new', element: <TypeEditorPage /> },
        { path: 'schema/:typeId', element: <TypeEditorPage /> },
        { path: 'connect', element: <ConnectPage /> },
      ] : []),
      { path: 'settings', element: <SettingsPage /> },
      { path: '*', element: <NotFound inline /> },
    ],
  },
  { path: '*', element: <NotFound /> },
], { basename: BASE_PATH || undefined });
