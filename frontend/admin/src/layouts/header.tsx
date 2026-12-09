import { useQueryClient } from '@tanstack/react-query';
import {
  ChevronRight,
  LogOut,
  Maximize2,
  Menu,
  Minimize2,
  Moon,
  PanelLeft,
  PanelLeftClose,
  PanelLeftOpen,
  RotateCw,
  Search,
  Sun,
} from 'lucide-react';
import { useEffect, useMemo, useState } from 'react';
import { Link, useLocation, useNavigate } from 'react-router';
import { apiPost, errorMessage, errorStatus } from '@/api/http';
import { Avatar, AvatarFallback } from '@/components/ui/avatar';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import {
  CommandDialog,
  CommandEmpty,
  CommandGroup,
  CommandInput,
  CommandItem,
  CommandList,
} from '@/components/ui/command';
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuLabel,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from '@/components/ui/dropdown-menu';
import { Tooltip, TooltipContent, TooltipProvider, TooltipTrigger } from '@/components/ui/tooltip';
import { toast } from '@/lib/toast';
import { cn } from '@/lib/utils';
import { deriveBreadcrumbs, flattenMenuLeaves } from '@/router/menu';
import { type AppRouteConfig, type MenuItem, pages } from '@/router/types';
import { useAuthStore } from '@/stores/auth-store';
import { useLayoutStore } from '@/stores/layout-store';
import { useTabsStore } from '@/stores/tabs-store';
import { useThemeStore } from '@/stores/theme-store';

interface HeaderProps {
  routes: AppRouteConfig[];
  menuItems: MenuItem[];
}

export function Header({ routes, menuItems }: HeaderProps) {
  const location = useLocation();
  const navigate = useNavigate();
  const queryClient = useQueryClient();

  const collapsed = useLayoutStore((s) => s.sidebarCollapsed);
  const toggleSidebar = useLayoutStore((s) => s.toggleSidebar);
  const setMobileSidebarOpen = useLayoutStore((s) => s.setMobileSidebarOpen);

  const mode = useThemeStore((s) => s.mode);
  const semiDarkSidebar = useThemeStore((s) => s.semiDarkSidebar);
  const toggleMode = useThemeStore((s) => s.toggleMode);
  const toggleSemiDarkSidebar = useThemeStore((s) => s.toggleSemiDarkSidebar);

  const username = useAuthStore((s) => s.username);
  const role = useAuthStore((s) => s.role);
  const clearSession = useAuthStore((s) => s.clearSession);

  const activeKey = useTabsStore((s) => s.activeKey);
  const refreshTab = useTabsStore((s) => s.refreshTab);
  const resetTabs = useTabsStore((s) => s.resetTabs);

  const [searchOpen, setSearchOpen] = useState(false);
  const [isFullscreen, setIsFullscreen] = useState(false);
  const [refreshing, setRefreshing] = useState(false);
  const [loggingOut, setLoggingOut] = useState(false);

  const breadcrumbs = useMemo(
    () => deriveBreadcrumbs(routes, location.pathname),
    [routes, location.pathname],
  );
  const searchableItems = useMemo(() => flattenMenuLeaves(menuItems), [menuItems]);

  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === 'k') {
        e.preventDefault();
        setSearchOpen((open) => !open);
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, []);

  useEffect(() => {
    const onFsChange = () => setIsFullscreen(Boolean(document.fullscreenElement));
    document.addEventListener('fullscreenchange', onFsChange);
    return () => document.removeEventListener('fullscreenchange', onFsChange);
  }, []);

  const handleFullscreen = async () => {
    if (!document.fullscreenElement) {
      await document.documentElement.requestFullscreen?.();
    } else {
      await document.exitFullscreen?.();
    }
  };

  const handleRefresh = () => {
    refreshTab(activeKey);
    void queryClient.invalidateQueries();
    setRefreshing(true);
    window.setTimeout(() => setRefreshing(false), 380);
  };

  const handleLogout = async () => {
    if (loggingOut) return;
    setLoggingOut(true);
    try {
      await apiPost('logout', undefined, { expiresOn401: false });
      clearSession();
      resetTabs();
      queryClient.clear();
      void navigate(pages.login, { replace: true });
    } catch (error) {
      if (errorStatus(error) === 401) {
        clearSession();
        resetTabs();
        queryClient.clear();
        void navigate(pages.login, { replace: true });
      } else {
        toast.error(errorMessage(error));
      }
    } finally {
      setLoggingOut(false);
    }
  };

  const displayName = username || (role === 'admin' ? 'admin' : '当前用户');
  const roleLabel = role === 'admin' ? '高级管理员' : role === 'viewer' ? '只读用户' : '已登录';
  const initials = displayName.slice(0, 2).toUpperCase();
  const modeActionLabel = mode === 'dark' ? '切换白天模式' : '切换夜间模式';
  const isSemiDarkActive = mode === 'light' && semiDarkSidebar;
  const semiDarkActionLabel = isSemiDarkActive ? '关闭半深色侧边栏' : '开启半深色侧边栏';

  return (
    <TooltipProvider delayDuration={150}>
      <header className="flex h-12 shrink-0 items-center justify-between border-b border-border bg-background px-3">
        {/* Left: mobile menu + collapse + quick refresh + breadcrumbs */}
        <div className="flex min-w-0 items-center gap-1">
          <Button
            variant="ghost"
            size="icon"
            className="md:hidden"
            aria-label="打开菜单"
            onClick={() => setMobileSidebarOpen(true)}
          >
            <Menu className="h-4 w-4" />
          </Button>

          <Tooltip>
            <TooltipTrigger asChild>
              <Button
                variant="ghost"
                size="icon"
                className="hidden md:inline-flex"
                aria-label={collapsed ? '展开侧边栏' : '折叠侧边栏'}
                onClick={toggleSidebar}
              >
                {collapsed ? (
                  <PanelLeftOpen className="h-4 w-4" />
                ) : (
                  <PanelLeftClose className="h-4 w-4" />
                )}
              </Button>
            </TooltipTrigger>
            <TooltipContent>{collapsed ? '展开侧边栏' : '折叠侧边栏'}</TooltipContent>
          </Tooltip>

          <Tooltip>
            <TooltipTrigger asChild>
              <Button
                variant="ghost"
                size="icon"
                aria-label="刷新当前页"
                onClick={handleRefresh}
              >
                <RotateCw className={cn('h-4 w-4 transition-transform', refreshing && 'animate-spin')} />
              </Button>
            </TooltipTrigger>
            <TooltipContent>刷新当前页</TooltipContent>
          </Tooltip>

          <nav aria-label="面包屑" className="ml-1 hidden items-center gap-1 truncate text-sm sm:flex">
            {breadcrumbs.map((crumb, idx) => {
              const isLast = idx === breadcrumbs.length - 1;
              return (
                <span key={crumb.path} className="flex items-center gap-1 truncate">
                  {idx > 0 && <ChevronRight className="h-3.5 w-3.5 shrink-0 text-muted-foreground" />}
                  {isLast ? (
                    <span className="truncate font-medium text-foreground">{crumb.title}</span>
                  ) : (
                    <Link
                      to={crumb.path}
                      className="truncate text-muted-foreground transition-colors hover:text-foreground"
                    >
                      {crumb.title}
                    </Link>
                  )}
                </span>
              );
            })}
          </nav>
        </div>

        {/* Right: pill search, fullscreen, day/night toggle (color picker removed), user dropdown */}
        <div className="flex items-center gap-1">
          <button
            type="button"
            onClick={() => setSearchOpen(true)}
            aria-label="全局菜单搜索"
            className="mr-1 flex h-8 items-center gap-2.5 rounded-2xl bg-muted/70 px-3 text-xs text-muted-foreground transition-colors hover:bg-muted hover:text-foreground cursor-pointer"
          >
            <Search className="h-3.5 w-3.5" />
            <span className="hidden sm:inline">搜索</span>
            <kbd className="hidden h-5 items-center rounded-sm bg-background px-1.5 font-mono text-[10px] font-medium text-muted-foreground shadow-2xs sm:inline-flex">
              ⌘K
            </kbd>
          </button>

          <Tooltip>
            <TooltipTrigger asChild>
              <Button
                variant="ghost"
                size="icon"
                aria-label={isFullscreen ? '退出全屏' : '切换全屏'}
                onClick={handleFullscreen}
                className="hidden rounded-full sm:inline-flex"
              >
                {isFullscreen ? (
                  <Minimize2 className="h-4 w-4" />
                ) : (
                  <Maximize2 className="h-4 w-4" />
                )}
              </Button>
            </TooltipTrigger>
            <TooltipContent>{isFullscreen ? '退出全屏' : '全屏'}</TooltipContent>
          </Tooltip>

          <Tooltip>
            <TooltipTrigger asChild>
              <Button
                variant="ghost"
                size="icon"
                aria-label={semiDarkActionLabel}
                aria-pressed={isSemiDarkActive}
                onClick={toggleSemiDarkSidebar}
                className={cn(
                  'rounded-full',
                  isSemiDarkActive && 'bg-accent text-foreground',
                )}
              >
                <PanelLeft className="h-4 w-4" />
              </Button>
            </TooltipTrigger>
            <TooltipContent>{semiDarkActionLabel}</TooltipContent>
          </Tooltip>

          <Tooltip>
            <TooltipTrigger asChild>
              <Button
                variant="ghost"
                size="icon"
                aria-label={modeActionLabel}
                onClick={toggleMode}
                className="rounded-full"
              >
                {mode === 'dark' ? <Sun className="h-4 w-4" /> : <Moon className="h-4 w-4" />}
              </Button>
            </TooltipTrigger>
            <TooltipContent>{modeActionLabel}</TooltipContent>
          </Tooltip>

          <DropdownMenu>
            <DropdownMenuTrigger asChild>
              <button
                type="button"
                aria-label="用户菜单"
                className="ml-1 flex items-center gap-2 rounded-full p-1 pr-2 text-sm transition-colors hover:bg-accent cursor-pointer"
              >
                <div className="relative">
                  <Avatar className="h-7 w-7">
                    <AvatarFallback>{initials}</AvatarFallback>
                  </Avatar>
                  <span
                    aria-hidden="true"
                    className="absolute right-0 bottom-0 size-2.5 rounded-full bg-emerald-500 ring-2 ring-background"
                  />
                </div>
                <span className="hidden max-w-24 truncate font-medium md:inline">
                  {displayName}
                </span>
              </button>
            </DropdownMenuTrigger>
            <DropdownMenuContent align="end" className="w-48">
              <DropdownMenuLabel className="font-normal">
                <div className="flex flex-col space-y-1.5">
                  <p className="truncate text-sm font-medium leading-none text-foreground">
                    {displayName}
                  </p>
                  <div>
                    <Badge variant={role === 'admin' ? 'default' : 'secondary'} className="text-[10px]">
                      {roleLabel}
                    </Badge>
                  </div>
                </div>
              </DropdownMenuLabel>
              <DropdownMenuSeparator />
              <DropdownMenuItem
                disabled={loggingOut}
                onClick={() => void handleLogout()}
                className="text-destructive focus:text-destructive"
              >
                <LogOut className="h-4 w-4" />
                {loggingOut ? '退出中…' : '退出登录'}
              </DropdownMenuItem>
            </DropdownMenuContent>
          </DropdownMenu>
        </div>

        <CommandDialog open={searchOpen} onOpenChange={setSearchOpen}>
          <CommandInput placeholder="输入菜单名称快速跳转..." />
          <CommandList>
            <CommandEmpty>未找到匹配的菜单</CommandEmpty>
            <CommandGroup heading="可访问页面">
              {searchableItems.map((item) => {
                const Icon = item.icon;
                return (
                  <CommandItem
                    key={item.path}
                    value={`${item.title} ${item.group} ${item.path}`}
                    onSelect={() => {
                      void navigate(item.path);
                      setSearchOpen(false);
                    }}
                  >
                    {Icon && <Icon className="h-4 w-4 text-muted-foreground" />}
                    <span>{item.title}</span>
                    <span className="ml-auto text-xs text-muted-foreground">{item.group}</span>
                  </CommandItem>
                );
              })}
            </CommandGroup>
          </CommandList>
        </CommandDialog>
      </header>
    </TooltipProvider>
  );
}
