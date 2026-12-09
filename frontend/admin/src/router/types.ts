import type { LucideIcon } from 'lucide-react';
import { BookOpen, FileText, ScrollText, UserCheck, Users } from 'lucide-react';
import type * as React from 'react';

export const pages = {
  catalog: '/admin/',
  entry: '/admin/entry',
  players: '/admin/players',
  player: '/admin/player',
  users: '/admin/users',
  login: '/admin/login',
} as const;

export function pageHref(path: string, params: Record<string, string>) {
  const query = new URLSearchParams(params).toString();
  return query ? `${path}?${query}` : path;
}

export interface RouteMeta {
  title: string;
  icon?: LucideIcon;
  hidden?: boolean;
  pinned?: boolean;
  keepAlive?: boolean;
  activeMenu?: string;
  parentPath?: string;
}

export interface AppRouteConfig {
  path: string;
  meta: RouteMeta;
  element?: React.ReactNode;
  children?: AppRouteConfig[];
}

export interface MenuItem {
  path: string;
  title: string;
  icon?: LucideIcon;
  children?: MenuItem[];
}

export interface BreadcrumbItem {
  path: string;
  title: string;
}

export const STATIC_ROUTES_META = {
  catalog: {
    path: pages.catalog,
    meta: {
      title: '内容目录',
      icon: BookOpen,
      pinned: true,
      keepAlive: true,
    },
  },
  entry: {
    path: pages.entry,
    meta: {
      title: '条目详情',
      icon: FileText,
      hidden: true,
      keepAlive: false,
      activeMenu: pages.catalog,
      parentPath: pages.catalog,
    },
  },
  players: {
    path: pages.players,
    meta: {
      title: '玩家记录',
      icon: ScrollText,
      keepAlive: true,
    },
  },
  player: {
    path: pages.player,
    meta: {
      title: '玩家详情',
      icon: UserCheck,
      hidden: true,
      keepAlive: false,
      activeMenu: pages.players,
      parentPath: pages.players,
    },
  },
  users: {
    path: pages.users,
    meta: {
      title: '用户管理',
      icon: Users,
      keepAlive: true,
    },
  },
} as const;
