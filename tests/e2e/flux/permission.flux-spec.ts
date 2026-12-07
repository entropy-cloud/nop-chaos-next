/**
 * Migrated from tests/e2e/permission.spec.ts (Playwright).
 * Permission-filtered menus hide restricted entries; direct URL → forbidden.
 * `page.route` → `ft.addInitScript` fetch-wrapping (applyRouteStubs).
 */
import { origin, applyRouteStubs, login, sleep, visible, type Ft } from './_ft';

const restrictedSiteMapResponse = {
  status: 0,
  data: {
    children: [
      {
        id: 'dashboard',
        displayName: 'Dashboard',
        routePath: '/dashboard',
        component: 'dashboard',
        hidden: false,
        meta: { sort: 1 },
      },
      {
        id: 'settings',
        displayName: 'Settings',
        routePath: '/settings',
        component: 'settings',
        hidden: false,
        meta: { sort: 5 },
        children: [
          {
            id: 'settings-theme',
            displayName: 'Theme Settings',
            routePath: '/settings/theme',
            component: 'settings/theme',
            hidden: false,
            meta: { roles: ['super-admin'] },
          },
        ],
      },
    ],
  },
};

const restrictedMenuResponse = {
  home: '/dashboard',
  items: [
    {
      id: 'dashboard',
      title: 'Dashboard',
      path: '/dashboard',
      icon: 'layout-dashboard',
      pageType: 'builtin',
      componentId: 'dashboard',
      sort: 1,
    },
    {
      id: 'settings',
      title: 'Settings',
      path: '/settings',
      icon: 'settings',
      pageType: 'builtin',
      componentId: 'settings-home',
      sort: 5,
      children: [
        {
          id: 'settings-theme',
          title: 'Theme Settings',
          path: '/settings/theme',
          icon: 'palette',
          pageType: 'builtin',
          componentId: 'settings-theme',
          roles: ['super-admin'],
        },
      ],
    },
  ],
};

export default async function permission(ft: Ft) {
  await applyRouteStubs(ft, [
    ['/r/SiteMapApi__getSiteMap', 200, restrictedSiteMapResponse],
    ['/data/menu-config.json', 200, restrictedMenuResponse],
  ]);
  await login(ft, 'nop', '123');
  await sleep(ft, 2000);

  const navText = await ft.evaluate<string>(`(function(){
    var nav = document.querySelector('nav[aria-label="Primary navigation"]') || document.querySelector('aside') || document.body;
    return nav.innerText || '';
  })()`);
  if (!navText.includes('Dashboard'))
    throw new Error(`nav missing Dashboard: ${navText.slice(0, 200)}`);
  if (!navText.includes('Settings'))
    throw new Error(`nav missing Settings: ${navText.slice(0, 200)}`);
  if (navText.includes('Theme Settings'))
    throw new Error(`restricted menu leaked: ${navText.slice(0, 200)}`);

  await ft.goto(origin() + '/#/settings/theme');
  await sleep(ft, 2000);
  const hash = await ft.evaluate<string>('window.location.hash');
  if (!/#\/settings\/theme$/.test(hash)) throw new Error(`unexpected hash ${hash}`);
  // app i18n: en-US 'Access denied' / zh-CN '无权限访问'; accept either, keep semantic strength.
  await visible(ft, /Access denied|无权限访问/);
  await visible(ft, /does not permit access to this route|当前角色集合不允许访问此路由/);
}
