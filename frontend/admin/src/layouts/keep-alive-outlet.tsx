import { Activity, useEffect, useMemo, useRef } from 'react';
import { useLocation } from 'react-router';
import { findRouteByPath } from '@/router/menu';
import type { AppRouteConfig } from '@/router/types';
import { useTabsStore } from '@/stores/tabs-store';

interface KeepAliveOutletProps {
  routes: AppRouteConfig[];
}

export function KeepAliveOutlet({ routes }: KeepAliveOutletProps) {
  const location = useLocation();
  const tabs = useTabsStore((s) => s.tabs);

  const cacheRef = useRef<Map<string, React.ReactNode>>(new Map());

  const activeRoute = useMemo(
    () => findRouteByPath(routes, location.pathname),
    [routes, location.pathname],
  );

  const openKeys = useMemo(() => new Set(tabs.map((t) => t.key)), [tabs]);

  useEffect(() => {
    for (const cachedKey of Array.from(cacheRef.current.keys())) {
      if (!openKeys.has(cachedKey)) {
        cacheRef.current.delete(cachedKey);
      }
    }
  }, [openKeys]);

  if (
    activeRoute &&
    activeRoute.meta.keepAlive !== false &&
    !cacheRef.current.has(activeRoute.path)
  ) {
    cacheRef.current.set(activeRoute.path, activeRoute.element);
  }

  const keepAliveTabs = tabs.filter(
    (tab) => tab.keepAlive !== false && cacheRef.current.has(tab.key),
  );

  const isCurrentCached = Boolean(
    activeRoute && activeRoute.meta.keepAlive !== false && cacheRef.current.has(activeRoute.path),
  );

  const activeTab = tabs.find((t) => t.key === location.pathname);

  return (
    <div className="relative min-h-full w-full">
      {keepAliveTabs.map((tab) => {
        const isActive = tab.key === location.pathname;
        return (
          <Activity key={`${tab.key}:${tab.revision}`} mode={isActive ? 'visible' : 'hidden'}>
            <div className={isActive ? 'animate-vben-fade-slide w-full' : 'w-full'}>
              {cacheRef.current.get(tab.key)}
            </div>
          </Activity>
        );
      })}
      {!isCurrentCached && activeRoute ? (
        <div
          key={`${location.pathname}${location.search}:${activeTab?.revision ?? 0}`}
          className="animate-vben-fade-slide w-full"
        >
          {activeRoute.element}
        </div>
      ) : null}
    </div>
  );
}
