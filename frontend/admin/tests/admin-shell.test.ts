import assert from 'node:assert/strict';
import { test } from 'node:test';
import React from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { MemoryRouter } from 'react-router';
import { AppProviders } from '../src/App';
import { AppRoutes, appRoutes } from '../src/router';
import { buildMenuTree, deriveBreadcrumbs, resolveActiveMenuPath } from '../src/router/menu';
import { pages } from '../src/router/types';
import {
  HOME_TAB,
  addOrUpdateTab,
  removeAllClosableTabs,
  removeOtherTabs,
  removeTab,
} from '../src/stores/tabs-store';
import { useThemeStore } from '../src/stores/theme-store';

test('theme store supports only day/night light and dark modes without accent colors', () => {
  assert.equal(useThemeStore.getState().mode, 'light');
  assert.equal('accent' in useThemeStore.getState(), false);
  useThemeStore.getState().toggleMode();
  assert.equal(useThemeStore.getState().mode, 'dark');
  useThemeStore.getState().toggleMode();
  assert.equal(useThemeStore.getState().mode, 'light');
});

test('menu tree hides detail pages while resolving active menu and breadcrumbs', () => {
  const tree = buildMenuTree(appRoutes);
  assert.deepEqual(
    tree.map((item) => item.path),
    [pages.catalog, pages.players, pages.users],
  );
  assert.equal(resolveActiveMenuPath(appRoutes, pages.entry), pages.catalog);
  assert.equal(resolveActiveMenuPath(appRoutes, pages.player), pages.players);
  assert.deepEqual(deriveBreadcrumbs(appRoutes, pages.entry), [
    { path: pages.catalog, title: '内容目录' },
    { path: pages.entry, title: '条目详情' },
  ]);
  assert.deepEqual(deriveBreadcrumbs(appRoutes, pages.player), [
    { path: pages.players, title: '玩家记录' },
    { path: pages.player, title: '玩家详情' },
  ]);
});

test('tabs store retains query parameters when switching and closing detail tabs', () => {
  let tabs = addOrUpdateTab([HOME_TAB], {
    key: pages.catalog,
    path: '/admin/?q=wood&page=2',
    title: '内容目录',
    pinned: true,
    keepAlive: true,
  });
  tabs = addOrUpdateTab(tabs, {
    key: pages.entry,
    path: '/admin/entry?id=term:item.wood',
    title: '条目详情',
    keepAlive: false,
  });
  assert.equal(tabs.length, 2);

  const closed = removeTab(tabs, pages.entry, pages.entry);
  assert.equal(closed.nextActiveKey, pages.catalog);
  assert.equal(closed.nextPath, '/admin/?q=wood&page=2');

  const keptOnlyDetail = removeOtherTabs(tabs, pages.entry);
  assert.equal(keptOnlyDetail.length, 2);
  const onlyPinned = removeAllClosableTabs(tabs);
  assert.equal(onlyPinned.length, 1);
  assert.equal(onlyPinned[0]?.path, '/admin/?q=wood&page=2');
});

test('app routes render admin shell on /admin/ and login page on /admin/login without blank redirect loop', () => {
  const catalogHtml = renderToStaticMarkup(
    React.createElement(
      AppProviders,
      null,
      React.createElement(MemoryRouter, { initialEntries: ['/admin/'] }, React.createElement(AppRoutes)),
    ),
  );
  assert.match(catalogHtml, /内容目录/);
  assert.match(catalogHtml, /玩家记录/);
  assert.match(catalogHtml, /用户管理/);
  assert.doesNotMatch(catalogHtml, /切换主题主色/);

  const loginHtml = renderToStaticMarkup(
    React.createElement(
      AppProviders,
      null,
      React.createElement(MemoryRouter, { initialEntries: ['/admin/login'] }, React.createElement(AppRoutes)),
    ),
  );
  assert.match(loginHtml, /管理登录/);
  assert.doesNotMatch(loginHtml, /切换主题主色/);
});
