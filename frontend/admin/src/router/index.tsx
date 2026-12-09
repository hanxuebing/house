import { useQueryClient } from '@tanstack/react-query';
import { useEffect } from 'react';
import { Navigate, Route, Routes, useLocation, useNavigate } from 'react-router';
import { setUnauthorizedHandler } from '@/api/http';
import { LoginPage } from '@/features/auth/login-page';
import { NotFoundPage } from '@/features/auth/not-found-page';
import { CatalogPage } from '@/features/catalog/catalog-page';
import { EntryPage } from '@/features/catalog/entry-page';
import { PlayerDetailPage } from '@/features/players/player-detail-page';
import { PlayersPage } from '@/features/players/players-page';
import { UsersPage } from '@/features/users/users-page';
import { AdminShell } from '@/layouts/admin-shell';
import { useTabsStore } from '@/stores/tabs-store';
import { findRouteByPath } from './menu';
import { type AppRouteConfig, STATIC_ROUTES_META, pages } from './types';

export const appRoutes: AppRouteConfig[] = [
  {
    ...STATIC_ROUTES_META.catalog,
    element: <CatalogPage />,
  },
  {
    ...STATIC_ROUTES_META.entry,
    element: <EntryPage />,
  },
  {
    ...STATIC_ROUTES_META.players,
    element: <PlayersPage />,
  },
  {
    ...STATIC_ROUTES_META.player,
    element: <PlayerDetailPage />,
  },
  {
    ...STATIC_ROUTES_META.users,
    element: <UsersPage />,
  },
];

function ShellRouter() {
  const location = useLocation();
  if (location.pathname === '/admin') {
    return <Navigate to={`${pages.catalog}${location.search}`} replace />;
  }
  const matched = findRouteByPath(appRoutes, location.pathname);
  if (!matched) {
    return <NotFoundPage />;
  }
  return <AdminShell routes={appRoutes} />;
}

export function AppRoutes() {
  const navigate = useNavigate();
  const queryClient = useQueryClient();
  const resetTabs = useTabsStore((s) => s.resetTabs);

  useEffect(() => {
    setUnauthorizedHandler(() => {
      resetTabs();
      queryClient.clear();
      void navigate(pages.login, { replace: true });
    });
    return () => setUnauthorizedHandler(null);
  }, [navigate, queryClient, resetTabs]);

  return (
    <Routes>
      <Route path={pages.login} element={<LoginPage />} />
      <Route path="*" element={<ShellRouter />} />
    </Routes>
  );
}
