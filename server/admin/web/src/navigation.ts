import { inject, type InjectionKey } from 'vue';

export const pages = {
  catalog: '/admin/',
  entry: '/admin/entry',
  players: '/admin/players',
  users: '/admin/users',
  login: '/admin/login'
} as const;

export const sections = [
  { page: 'catalog', label: '内容目录' },
  { page: 'players', label: '玩家记录' },
  { page: 'users', label: '用户管理' }
] as const;

export type Page = keyof typeof pages;
export type Navigate = (href: string, replace?: boolean) => void;
export const navigationKey: InjectionKey<Navigate> = Symbol('admin navigation');

export function useNavigate(): Navigate {
  return inject(navigationKey)!;
}
