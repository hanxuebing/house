import { useEffect, useRef } from 'react';
import { Heading } from '@radix-ui/themes';
import { Outlet, Route, Routes, useLocation } from 'react-router';
import { AdminSidebar } from './AdminSidebar';
import { CatalogView } from './CatalogView';
import { EntryView } from './EntryView';
import { LoginView } from './LoginView';
import { PlayerDetailView, PlayersView } from './PlayersView';
import { UsersView } from './UsersView';
import { pages } from './navigation';

function AdminLayout() {
  const { pathname, search } = useLocation();
  const content = useRef<HTMLElement>(null);
  const view = pathname + search;
  const previous = useRef(view);

  useEffect(() => {
    if (previous.current === view) return;
    previous.current = view;
    window.scrollTo(0, 0);
    content.current?.focus({ preventScroll: true });
  }, [view]);

  return (
    <div className="admin-layout">
      <AdminSidebar />
      <main className="admin-content" ref={content} tabIndex={-1}>
        <Outlet key={view} />
      </main>
    </div>
  );
}

export function App() {
  return (
    <Routes>
      <Route path={pages.login} element={<LoginView />} />
      <Route element={<AdminLayout />}>
        <Route path={pages.catalog} element={<CatalogView />} />
        <Route path={pages.entry} element={<EntryView />} />
        <Route path={pages.players} element={<PlayersView />} />
        <Route path={pages.player} element={<PlayerDetailView />} />
        <Route path={pages.users} element={<UsersView />} />
        <Route path="*" element={<Heading as="h1">找不到请求的内容。</Heading>} />
      </Route>
    </Routes>
  );
}
