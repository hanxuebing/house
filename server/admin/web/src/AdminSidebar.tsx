import { term } from '@district17/survival-engine/startup';
import { ArchiveIcon, ExitIcon, PersonIcon, ReaderIcon } from '@radix-ui/react-icons';
import { Button } from '@radix-ui/themes';
import { Link, useLocation, useNavigate } from 'react-router';
import { post } from './api';
import { pages } from './navigation';
import { useAction } from './requests';
import { ActionError } from './components';

const sections = [
  { href: pages.catalog, detail: pages.entry, label: '内容目录', Icon: ArchiveIcon },
  { href: pages.players, detail: pages.player, label: '玩家记录', Icon: ReaderIcon },
  { href: pages.users, detail: undefined, label: '用户管理', Icon: PersonIcon }
];

export function AdminSidebar() {
  const { pathname } = useLocation();
  const navigate = useNavigate();
  const { pending, actionError, run } = useAction();

  return (
    <aside className="sidebar">
      <div className="sidebar-brand">{term('game.title')}<span>游戏管理</span></div>
      <nav aria-label="主导航" className="sidebar-nav">
        {sections.map(({ href, detail, label, Icon }) => (
          <Link key={href} to={href} aria-current={pathname === href ? 'page' : pathname === detail ? 'location' : undefined}>
            <Icon aria-hidden="true" />
            {label}
          </Link>
        ))}
      </nav>
      <form className="sidebar-footer" method="post" action="/admin/logout" onSubmit={(event) => {
        event.preventDefault();
        void run(() => post('logout'), () => navigate(pages.login, { replace: true }));
      }}>
        <Button type="submit" variant="soft" disabled={pending}><ExitIcon aria-hidden="true" />退出</Button>
        <ActionError message={actionError} />
      </form>
    </aside>
  );
}
