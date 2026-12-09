import { useQueryClient } from '@tanstack/react-query';
import { ChevronDown, Pin, RefreshCw, X, XCircle } from 'lucide-react';
import { useState } from 'react';
import { useNavigate } from 'react-router';
import {
  ContextMenu,
  ContextMenuContent,
  ContextMenuItem,
  ContextMenuSeparator,
  ContextMenuTrigger,
} from '@/components/ui/context-menu';
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from '@/components/ui/dropdown-menu';
import { cn } from '@/lib/utils';
import { useTabsStore } from '@/stores/tabs-store';

export function TabBar() {
  const navigate = useNavigate();
  const queryClient = useQueryClient();
  const tabs = useTabsStore((s) => s.tabs);
  const activeKey = useTabsStore((s) => s.activeKey);
  const closeTab = useTabsStore((s) => s.closeTab);
  const closeOtherTabs = useTabsStore((s) => s.closeOtherTabs);
  const closeAllTabs = useTabsStore((s) => s.closeAllTabs);
  const refreshTab = useTabsStore((s) => s.refreshTab);

  const activeTab = tabs.find((t) => t.key === activeKey);
  const [refreshing, setRefreshing] = useState(false);

  const handleRefresh = (key: string) => {
    refreshTab(key);
    void queryClient.invalidateQueries();
    setRefreshing(true);
    window.setTimeout(() => setRefreshing(false), 380);
  };

  const handleClose = (key: string) => {
    const wasActive = key === activeKey;
    const nextPath = closeTab(key);
    if (wasActive) {
      void navigate(nextPath);
    }
  };

  return (
    <div className="flex h-[38px] shrink-0 items-center justify-between border-b border-border bg-background select-none">
      <div
        role="tablist"
        aria-label="已打开标签页"
        className="tabs-chrome-track flex h-full flex-1 items-end overflow-x-auto overflow-y-hidden pt-[3px] pr-6 pl-1"
      >
        {tabs.map((tab, i) => {
          const isActive = tab.key === activeKey;
          return (
            <ContextMenu key={tab.key}>
              <ContextMenuTrigger asChild>
                <div
                  role="tab"
                  aria-selected={isActive}
                  onClick={() => void navigate(tab.path)}
                  onMouseDown={(e) => {
                    if (e.button === 1 && !tab.pinned && tabs.length > 1) {
                      e.preventDefault();
                      handleClose(tab.key);
                    }
                  }}
                  className={cn(
                    'tabs-chrome__item group relative -mr-3 flex h-full shrink-0 cursor-pointer items-center',
                    isActive && 'is-active z-[2]',
                  )}
                >
                  <div className="relative flex h-full items-center px-1">
                    {i !== 0 && !isActive && (
                      <div className="tabs-chrome__divider pointer-events-none absolute top-1/2 left-[var(--gap)] z-0 h-4 w-px -translate-y-1/2 bg-border transition-opacity" />
                    )}

                    <div className="tabs-chrome__background pointer-events-none absolute inset-0 z-0 px-[calc(var(--gap)-1px)] transition-all duration-150">
                      <div
                        className={cn(
                          'tabs-chrome__background-content h-full rounded-tl-[var(--gap)] rounded-tr-[var(--gap)] transition-colors duration-150',
                          isActive && 'bg-primary/15 dark:bg-accent',
                        )}
                      />
                      <svg
                        className={cn(
                          'absolute bottom-0 -left-px fill-transparent transition-colors duration-150',
                          isActive && 'fill-primary/15 dark:fill-accent',
                        )}
                        height="7"
                        width="7"
                      >
                        <path d="M 0 7 A 7 7 0 0 0 7 0 L 7 7 Z" />
                      </svg>
                      <svg
                        className={cn(
                          'absolute -right-px bottom-0 fill-transparent transition-colors duration-150',
                          isActive && 'fill-primary/15 dark:fill-accent',
                        )}
                        height="7"
                        width="7"
                      >
                        <path d="M 0 0 A 7 7 0 0 0 7 7 L 0 7 Z" />
                      </svg>
                    </div>

                    <div
                      className={cn(
                        'relative z-[2] mx-[calc(var(--gap)*1.5)] flex h-full items-center gap-1.5 pr-4 pl-1.5 text-xs transition-colors duration-150',
                        isActive
                          ? 'font-medium text-primary dark:text-accent-foreground'
                          : 'text-muted-foreground group-hover:text-foreground',
                      )}
                    >
                      <span className="max-w-28 truncate">{tab.title}</span>
                    </div>

                    <div className="absolute top-1/2 right-[calc(var(--gap)+4px)] z-[3] flex size-4 -translate-y-1/2 items-center justify-center">
                      {tab.pinned ? (
                        <Pin className="size-3 opacity-60" />
                      ) : (
                        <button
                          type="button"
                          aria-label={`关闭 ${tab.title}`}
                          onClick={(e) => {
                            e.stopPropagation();
                            handleClose(tab.key);
                          }}
                          className="flex size-4 items-center justify-center rounded-full opacity-70 transition-colors hover:bg-foreground/10 hover:opacity-100 cursor-pointer"
                        >
                          <X className="size-3" />
                        </button>
                      )}
                    </div>
                  </div>
                </div>
              </ContextMenuTrigger>

              <ContextMenuContent>
                <ContextMenuItem
                  onClick={() => {
                    if (!isActive) void navigate(tab.path);
                    handleRefresh(tab.key);
                  }}
                >
                  <RefreshCw className="h-3.5 w-3.5" />
                  刷新当前页
                </ContextMenuItem>
                <ContextMenuSeparator />
                <ContextMenuItem disabled={tab.pinned} onClick={() => handleClose(tab.key)}>
                  <X className="h-3.5 w-3.5" />
                  关闭当前
                </ContextMenuItem>
                <ContextMenuItem
                  onClick={() => {
                    const nextPath = closeOtherTabs(tab.key);
                    void navigate(nextPath);
                  }}
                >
                  <XCircle className="h-3.5 w-3.5" />
                  关闭其他
                </ContextMenuItem>
                <ContextMenuItem
                  onClick={() => {
                    const nextPath = closeAllTabs();
                    void navigate(nextPath);
                  }}
                >
                  <XCircle className="h-3.5 w-3.5" />
                  关闭全部
                </ContextMenuItem>
              </ContextMenuContent>
            </ContextMenu>
          );
        })}
      </div>

      <div className="flex h-full shrink-0 items-center border-l border-border">
        <button
          type="button"
          title="刷新当前页"
          aria-label="刷新当前标签页"
          onClick={() => handleRefresh(activeKey)}
          className="flex h-full w-9 items-center justify-center text-muted-foreground transition-colors hover:bg-muted hover:text-foreground cursor-pointer"
        >
          <RefreshCw className={cn('h-3.5 w-3.5 transition-transform', refreshing && 'animate-spin')} />
        </button>

        <DropdownMenu>
          <DropdownMenuTrigger asChild>
            <button
              type="button"
              title="标签页操作"
              aria-label="更多标签页操作"
              className="flex h-full w-9 items-center justify-center border-l border-border text-muted-foreground transition-colors hover:bg-muted hover:text-foreground cursor-pointer"
            >
              <ChevronDown className="h-3.5 w-3.5" />
            </button>
          </DropdownMenuTrigger>
          <DropdownMenuContent align="end" className="w-36">
            <DropdownMenuItem onClick={() => handleRefresh(activeKey)}>
              <RefreshCw className="h-3.5 w-3.5" />
              刷新当前页
            </DropdownMenuItem>
            <DropdownMenuSeparator />
            <DropdownMenuItem
              disabled={Boolean(activeTab?.pinned)}
              onClick={() => handleClose(activeKey)}
            >
              <X className="h-3.5 w-3.5" />
              关闭当前
            </DropdownMenuItem>
            <DropdownMenuItem
              onClick={() => {
                const nextPath = closeOtherTabs(activeKey);
                void navigate(nextPath);
              }}
            >
              <XCircle className="h-3.5 w-3.5" />
              关闭其他
            </DropdownMenuItem>
            <DropdownMenuItem
              onClick={() => {
                const nextPath = closeAllTabs();
                void navigate(nextPath);
              }}
            >
              <XCircle className="h-3.5 w-3.5" />
              关闭全部
            </DropdownMenuItem>
          </DropdownMenuContent>
        </DropdownMenu>
      </div>
    </div>
  );
}
