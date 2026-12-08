import { useQuery } from '@tanstack/react-query';
import { useEffect, useMemo, useRef } from 'react';
import { useLocation } from 'react-router';
import { type Users, apiGet } from '@/api/http';
import { buildMenuTree, findRouteByPath, resolveActiveMenuPath } from '@/router/menu';
import type { AppRouteConfig } from '@/router/types';
import { useAuthStore } from '@/stores/auth-store';
import { useTabsStore } from '@/stores/tabs-store';
import { Header } from './header';
import { KeepAliveOutlet } from './keep-alive-outlet';
import { Sidebar } from './sidebar';
import { TabBar } from './tab-bar';

interface AdminShellProps {
  routes: AppRouteConfig[];
}

export function AdminShell({ routes }: AdminShellProps) {
  const location = useLocation();
  const openTab = useTabsStore((s) => s.openTab);
  const role = useAuthStore((s) => s.role);
  const mainRef = useRef<HTMLElement>(null);

  // Hydrate current session role if not yet resolved (e.g. landing directly on /admin/players)
  useQuery({
    queryKey: ['session-role'],
    queryFn: ({ signal }) => apiGet<Users>('users', undefined, signal),
    enabled: role === null,
    staleTime: 60_000,
  });

  const menuItems = useMemo(() => buildMenuTree(routes), [routes]);
  const activeMenuPath = useMemo(
    () => resolveActiveMenuPath(routes, location.pathname),
    [routes, location.pathname],
  );

  useEffect(() => {
    const matched = findRouteByPath(routes, location.pathname);
    if (matched) {
      openTab({
        key: matched.path,
        path: `${location.pathname}${location.search}`,
        title: matched.meta.title,
        pinned: matched.meta.pinned,
        keepAlive: matched.meta.keepAlive,
      });
    }
    mainRef.current?.scrollTo?.({ top: 0 });
  }, [location.pathname, location.search, openTab, routes]);

  return (
    <div className="flex h-screen w-screen overflow-hidden bg-background text-foreground">
      <Sidebar items={menuItems} activeMenuPath={activeMenuPath} />
      <div className="flex min-w-0 flex-1 flex-col overflow-hidden">
        <Header routes={routes} menuItems={menuItems} />
        <TabBar />
        <main
          ref={mainRef}
          tabIndex={-1}
          className="flex-1 overflow-y-auto bg-background-deep p-4 outline-none md:p-5"
        >
          <div className="mx-auto max-w-7xl">
            <KeepAliveOutlet routes={routes} />
          </div>
        </main>
      </div>
    </div>
  );
}
