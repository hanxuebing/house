import axios from 'axios';
import { useAuthStore } from '@/stores/auth-store';

export const http = axios.create({
  baseURL: '/admin/api/v1/',
  timeout: 10_000,
});

export interface PageLinks {
  prev?: string;
  next?: string;
}

export interface CatalogItem {
  id: string;
  group: string;
  text: string;
}

export interface Catalog extends PageLinks {
  edit: boolean;
  items: CatalogItem[];
  total: number;
  query: string;
  group: string;
  groups: string[];
}

export interface Translation {
  code: string;
  label: string;
  source: string;
  value: string;
  revision: string;
}

export interface Entry {
  edit: boolean;
  id: string;
  group: string;
  cells: Translation[];
}

export interface PlayerRow {
  id: string;
  key: string;
  first: string;
  last: string;
  locale: string;
  new: string;
  continues: string;
}

export interface Players extends PageLinks {
  players: PlayerRow[];
}

export interface PlayerActivityRecord {
  id: string;
  action: string;
  locale: string;
  occurredAt: string;
}

export interface PlayerActivity extends PageLinks {
  records: PlayerActivityRecord[];
}

export interface PlayerDetail {
  player: PlayerRow;
  progress?: {
    stage: 'camp' | 'exploration' | 'launch' | 'flight' | 'finished';
    explored: number;
    exported: boolean;
    reportedAt: string;
  };
  device?: {
    model?: string;
    platform?: string;
    platformVersion?: string;
    architecture?: string;
    bitness?: string;
    browser?: string;
    logicalCores?: number;
    memoryGiB?: number;
  };
}

export interface AdminUserRow {
  id: string;
  name: string;
  role: 'admin' | 'viewer';
  enabled: boolean;
}

export interface Users {
  edit: boolean;
  users: AdminUserRow[];
}

let unauthorizedHandler: (() => void) | null = null;

export function setUnauthorizedHandler(handler: (() => void) | null) {
  unauthorizedHandler = handler;
}

export function errorStatus(error: unknown) {
  return axios.isAxiosError(error) ? error.response?.status : undefined;
}

export function errorMessage(error: unknown): string {
  const status = errorStatus(error);
  if (axios.isAxiosError(error) && status && status < 500) {
    const contentType = error.response?.headers['content-type'];
    const body = error.response?.data;
    if (
      typeof contentType === 'string' &&
      contentType.startsWith('text/plain') &&
      typeof body === 'string' &&
      body.trim()
    ) {
      return body;
    }
  }
  if (status === 401) return '用户名或密码错误';
  if (status === 403) return '当前账号无法执行此操作。';
  if (status === 404) return '找不到请求的内容。';
  if (status === 429) return '请求过于频繁，请稍后再试。';
  return '请求失败，请稍后重试。';
}

export async function apiGet<T>(
  path: string,
  params?: URLSearchParams,
  signal?: AbortSignal,
): Promise<T> {
  try {
    const response = await http.get<T>(path, { params, signal });
    const payload = response.data;
    if (
      payload &&
      typeof payload === 'object' &&
      'edit' in payload &&
      typeof payload.edit === 'boolean'
    ) {
      useAuthStore.getState().syncEditPermission(payload.edit);
    }
    return payload;
  } catch (error) {
    if (errorStatus(error) === 401) {
      useAuthStore.getState().clearSession();
      unauthorizedHandler?.();
    }
    throw error;
  }
}

export async function apiPost(
  path: string,
  data?: Record<string, string>,
  options?: { expiresOn401?: boolean },
): Promise<void> {
  const expiresOn401 = options?.expiresOn401 ?? true;
  try {
    await http.post(path, data);
  } catch (error) {
    if (expiresOn401 && errorStatus(error) === 401) {
      useAuthStore.getState().clearSession();
      unauthorizedHandler?.();
    }
    throw error;
  }
}
