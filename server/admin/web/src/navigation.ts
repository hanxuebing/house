export const pages = {
  catalog: '/admin/',
  entry: '/admin/entry',
  players: '/admin/players',
  player: '/admin/player',
  users: '/admin/users',
  login: '/admin/login'
} as const;

export function pageHref(path: string, params: Record<string, string>) {
  const query = new URLSearchParams(params).toString();
  return query ? `${path}?${query}` : path;
}
