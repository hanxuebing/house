import { term } from '@district17/survival-engine/startup';
import { ChevronDown, ChevronRight, ChevronsLeft, ChevronsRight, Layers } from 'lucide-react';
import { useState } from 'react';
import { useNavigate } from 'react-router';
import { Popover, PopoverContent, PopoverTrigger } from '@/components/ui/popover';
import { Tooltip, TooltipContent, TooltipProvider, TooltipTrigger } from '@/components/ui/tooltip';
import { cn } from '@/lib/utils';
import type { MenuItem } from '@/router/types';
import { useLayoutStore } from '@/stores/layout-store';
import { type ThemeMode, useThemeStore } from '@/stores/theme-store';

export function isSemiDarkSidebar(mode: ThemeMode, semiDarkSidebar: boolean): boolean {
  return mode === 'light' && semiDarkSidebar;
}

interface SidebarProps {
  items: MenuItem[];
  activeMenuPath: string;
}

function isBranchActive(item: MenuItem, activePath: string): boolean {
  if (item.path === activePath) return true;
  return Boolean(item.children?.some((child) => isBranchActive(child, activePath)));
}

function SidebarNavContent({
  items,
  activeMenuPath,
  collapsed,
  onNavigate,
}: {
  items: MenuItem[];
  activeMenuPath: string;
  collapsed: boolean;
  onNavigate: (path: string) => void;
}) {
  const [openGroups, setOpenGroups] = useState<Record<string, boolean>>({});

  const toggleGroup = (path: string) => {
    setOpenGroups((prev) => ({ ...prev, [path]: !prev[path] }));
  };

  return (
    <TooltipProvider delayDuration={150}>
      <nav aria-label="主导航" className="flex-1 space-y-1 overflow-y-auto px-2.5 py-3">
        {items.map((item) => {
          const Icon = item.icon;
          const active = isBranchActive(item, activeMenuPath);
          const hasChildren = Boolean(item.children && item.children.length > 0);

          if (collapsed) {
            if (hasChildren) {
              return (
                <Popover key={item.path}>
                  <PopoverTrigger asChild>
                    <button
                      type="button"
                      aria-label={item.title}
                      className={cn(
                        'flex h-10 w-full items-center justify-center rounded-md transition-colors cursor-pointer',
                        active
                          ? 'bg-primary/12 text-primary'
                          : 'text-sidebar-foreground hover:bg-accent hover:text-accent-foreground',
                      )}
                    >
                      {Icon && <Icon className="h-[18px] w-[18px]" />}
                    </button>
                  </PopoverTrigger>
                  <PopoverContent side="right" align="start" className="w-44 p-1.5">
                    <div className="px-2 py-1 text-xs font-semibold text-muted-foreground">
                      {item.title}
                    </div>
                    <div className="space-y-0.5">
                      {item.children?.map((child) => {
                        const ChildIcon = child.icon;
                        const childActive = activeMenuPath === child.path;
                        return (
                          <button
                            key={child.path}
                            type="button"
                            onClick={() => onNavigate(child.path)}
                            className={cn(
                              'flex w-full items-center gap-2 rounded-md px-2.5 py-1.5 text-sm transition-colors cursor-pointer',
                              childActive
                                ? 'bg-primary/12 font-medium text-primary'
                                : 'text-foreground hover:bg-accent',
                            )}
                          >
                            {ChildIcon && <ChildIcon className="h-4 w-4" />}
                            <span>{child.title}</span>
                          </button>
                        );
                      })}
                    </div>
                  </PopoverContent>
                </Popover>
              );
            }

            return (
              <Tooltip key={item.path}>
                <TooltipTrigger asChild>
                  <button
                    type="button"
                    aria-label={item.title}
                    aria-current={active ? 'page' : undefined}
                    onClick={() => onNavigate(item.path)}
                    className={cn(
                      'flex h-10 w-full items-center justify-center rounded-md transition-colors cursor-pointer',
                      active
                        ? 'bg-primary/12 text-primary'
                        : 'text-sidebar-foreground hover:bg-accent hover:text-accent-foreground',
                    )}
                  >
                    {Icon && <Icon className="h-[18px] w-[18px]" />}
                  </button>
                </TooltipTrigger>
                <TooltipContent side="right">{item.title}</TooltipContent>
              </Tooltip>
            );
          }

          if (hasChildren) {
            const expanded = openGroups[item.path] ?? active;
            return (
              <div key={item.path} className="space-y-0.5">
                <button
                  type="button"
                  onClick={() => toggleGroup(item.path)}
                  className={cn(
                    'flex h-9 w-full items-center justify-between rounded-md px-3 text-sm transition-colors cursor-pointer',
                    active
                      ? 'font-medium text-primary'
                      : 'text-sidebar-foreground hover:bg-accent hover:text-accent-foreground',
                  )}
                >
                  <span className="flex items-center gap-2.5 truncate">
                    {Icon && <Icon className="h-4 w-4 shrink-0" />}
                    <span className="truncate">{item.title}</span>
                  </span>
                  {expanded ? (
                    <ChevronDown className="h-3.5 w-3.5 shrink-0 opacity-60" />
                  ) : (
                    <ChevronRight className="h-3.5 w-3.5 shrink-0 opacity-60" />
                  )}
                </button>
                {expanded && (
                  <div className="space-y-0.5 pl-4">
                    {item.children?.map((child) => {
                      const ChildIcon = child.icon;
                      const childActive = activeMenuPath === child.path;
                      return (
                        <button
                          key={child.path}
                          type="button"
                          onClick={() => onNavigate(child.path)}
                          className={cn(
                            'flex h-9 w-full items-center gap-2.5 rounded-md px-3 text-sm transition-colors cursor-pointer',
                            childActive
                              ? 'bg-primary/12 font-medium text-primary'
                              : 'text-sidebar-foreground hover:bg-accent hover:text-accent-foreground',
                          )}
                        >
                          {ChildIcon && <ChildIcon className="h-4 w-4 shrink-0" />}
                          <span className="truncate">{child.title}</span>
                        </button>
                      );
                    })}
                  </div>
                )}
              </div>
            );
          }

          return (
            <button
              key={item.path}
              type="button"
              aria-current={active ? 'page' : undefined}
              onClick={() => onNavigate(item.path)}
              className={cn(
                'flex h-9 w-full items-center gap-2.5 rounded-md px-3 text-sm transition-colors cursor-pointer',
                active
                  ? 'bg-primary/12 font-medium text-primary'
                  : 'text-sidebar-foreground hover:bg-accent hover:text-accent-foreground',
              )}
            >
              {Icon && <Icon className="h-4 w-4 shrink-0" />}
              <span className="truncate">{item.title}</span>
            </button>
          );
        })}
      </nav>
    </TooltipProvider>
  );
}

export function Sidebar({ items, activeMenuPath }: SidebarProps) {
  const navigate = useNavigate();
  const collapsed = useLayoutStore((s) => s.sidebarCollapsed);
  const toggleSidebar = useLayoutStore((s) => s.toggleSidebar);
  const mobileOpen = useLayoutStore((s) => s.mobileSidebarOpen);
  const setMobileOpen = useLayoutStore((s) => s.setMobileSidebarOpen);
  const mode = useThemeStore((s) => s.mode);
  const semiDarkSidebar = useThemeStore((s) => s.semiDarkSidebar);
  const brandTitle = term('game.title');

  const isSemiDark = isSemiDarkSidebar(mode, semiDarkSidebar);

  const handleNavigate = (path: string) => {
    void navigate(path);
    setMobileOpen(false);
  };

  return (
    <>
      {/* Desktop Sidebar */}
      <aside
        className={cn(
          'relative hidden shrink-0 flex-col border-r border-sidebar-border bg-sidebar transition-[width] duration-200 md:flex',
          isSemiDark && 'dark',
          collapsed ? 'w-16' : 'w-56',
        )}
      >
        <div className="flex h-12 items-center gap-2.5 border-b border-sidebar-border px-4">
          <div className="flex h-7 w-7 shrink-0 items-center justify-center rounded-md bg-primary text-primary-foreground shadow-xs">
            <Layers className="h-4 w-4" />
          </div>
          {!collapsed && (
            <div className="flex min-w-0 items-baseline gap-1.5 truncate">
              <span className="truncate text-sm font-semibold tracking-tight text-foreground">
                {brandTitle}
              </span>
              <span className="shrink-0 text-xs text-muted-foreground">游戏管理</span>
            </div>
          )}
        </div>
        <SidebarNavContent
          items={items}
          activeMenuPath={activeMenuPath}
          collapsed={collapsed}
          onNavigate={handleNavigate}
        />

        <div className="flex h-10 shrink-0 items-center px-3">
          <button
            type="button"
            aria-label={collapsed ? '展开侧边栏' : '折叠侧边栏'}
            aria-pressed={collapsed}
            onClick={toggleSidebar}
            className="flex h-7 w-7 items-center justify-center rounded-sm bg-accent text-foreground/65 transition-colors hover:bg-muted hover:text-foreground cursor-pointer"
          >
            {collapsed ? <ChevronsRight className="size-4" /> : <ChevronsLeft className="size-4" />}
          </button>
        </div>
      </aside>

      {/* Mobile Drawer Overlay */}
      {mobileOpen && (
        <div className="fixed inset-0 z-50 flex md:hidden">
          <div
            className="fixed inset-0 bg-black/45"
            onClick={() => setMobileOpen(false)}
            aria-hidden="true"
          />
          <aside
            className={cn(
              'relative z-10 flex w-60 flex-col border-r border-sidebar-border bg-sidebar shadow-xl',
              isSemiDark && 'dark',
            )}
          >
            <div className="flex h-12 items-center gap-2.5 border-b border-sidebar-border px-4">
              <div className="flex h-7 w-7 shrink-0 items-center justify-center rounded-md bg-primary text-primary-foreground">
                <Layers className="h-4 w-4" />
              </div>
              <div className="flex min-w-0 items-baseline gap-1.5 truncate">
                <span className="truncate text-sm font-semibold text-foreground">{brandTitle}</span>
                <span className="shrink-0 text-xs text-muted-foreground">游戏管理</span>
              </div>
            </div>
            <SidebarNavContent
              items={items}
              activeMenuPath={activeMenuPath}
              collapsed={false}
              onNavigate={handleNavigate}
            />
          </aside>
        </div>
      )}
    </>
  );
}
