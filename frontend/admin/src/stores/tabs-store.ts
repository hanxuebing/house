import { create } from 'zustand';

export interface ViewTab {
  key: string;
  path: string;
  title: string;
  pinned?: boolean;
  keepAlive?: boolean;
  revision: number;
}

export const HOME_TAB: ViewTab = {
  key: '/admin/',
  path: '/admin/',
  title: '内容目录',
  pinned: true,
  keepAlive: true,
  revision: 0,
};

export function addOrUpdateTab(tabs: ViewTab[], incoming: Omit<ViewTab, 'revision'>): ViewTab[] {
  const existing = tabs.find((t) => t.key === incoming.key);
  if (existing) {
    return tabs.map((t) =>
      t.key === incoming.key ? { ...t, title: incoming.title, path: incoming.path } : t,
    );
  }
  return [...tabs, { ...incoming, revision: 0 }];
}

export function removeTab(
  tabs: ViewTab[],
  activeKey: string,
  targetKey: string,
): { tabs: ViewTab[]; nextActiveKey: string; nextPath: string } {
  const target = tabs.find((t) => t.key === targetKey);
  const currentActive = tabs.find((t) => t.key === activeKey);
  if (!target || target.pinned) {
    return {
      tabs,
      nextActiveKey: activeKey,
      nextPath: currentActive?.path ?? HOME_TAB.path,
    };
  }
  const index = tabs.findIndex((t) => t.key === targetKey);
  const nextTabs = tabs.filter((t) => t.key !== targetKey);

  if (activeKey !== targetKey) {
    return {
      tabs: nextTabs,
      nextActiveKey: activeKey,
      nextPath: currentActive?.path ?? HOME_TAB.path,
    };
  }
  const fallback = nextTabs[index] ?? nextTabs[index - 1] ?? HOME_TAB;
  return { tabs: nextTabs, nextActiveKey: fallback.key, nextPath: fallback.path };
}

export function removeOtherTabs(tabs: ViewTab[], keepKey: string): ViewTab[] {
  return tabs.filter((t) => t.pinned || t.key === keepKey);
}

export function removeAllClosableTabs(tabs: ViewTab[]): ViewTab[] {
  const pinned = tabs.filter((t) => t.pinned);
  return pinned.length > 0 ? pinned : [HOME_TAB];
}

interface TabsState {
  tabs: ViewTab[];
  activeKey: string;
  openTab: (tab: Omit<ViewTab, 'revision'>) => void;
  setActiveKey: (key: string) => void;
  closeTab: (key: string) => string;
  closeOtherTabs: (key: string) => string;
  closeAllTabs: () => string;
  refreshTab: (key: string) => void;
  resetTabs: () => void;
}

export const useTabsStore = create<TabsState>((set, get) => ({
  tabs: [HOME_TAB],
  activeKey: HOME_TAB.key,
  openTab: (tab) =>
    set((state) => ({
      tabs: addOrUpdateTab(state.tabs, tab),
      activeKey: tab.key,
    })),
  setActiveKey: (key) => set({ activeKey: key }),
  closeTab: (key) => {
    const result = removeTab(get().tabs, get().activeKey, key);
    set({ tabs: result.tabs, activeKey: result.nextActiveKey });
    return result.nextPath;
  },
  closeOtherTabs: (key) => {
    const nextTabs = removeOtherTabs(get().tabs, key);
    const kept = nextTabs.find((t) => t.key === key) ?? HOME_TAB;
    set({ tabs: nextTabs, activeKey: kept.key });
    return kept.path;
  },
  closeAllTabs: () => {
    const nextTabs = removeAllClosableTabs(get().tabs);
    const nextTab = nextTabs[0] ?? HOME_TAB;
    set({ tabs: nextTabs, activeKey: nextTab.key });
    return nextTab.path;
  },
  refreshTab: (key) =>
    set((state) => ({
      tabs: state.tabs.map((t) => (t.key === key ? { ...t, revision: t.revision + 1 } : t)),
    })),
  resetTabs: () => set({ tabs: [HOME_TAB], activeKey: HOME_TAB.key }),
}));
