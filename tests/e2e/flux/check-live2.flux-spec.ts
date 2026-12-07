/**
 * Migrated from tests/e2e/check-live2.spec.ts (Playwright).
 * Original `test.skip(!process.env.E2E_RUN_DEBUG_SCRIPTS)` manual debug;
 * hardcoded `BASE=localhost:4173`. No real assertions in original. Flux-test
 * in-page; no `process`. Gate `window.__FLUX_RUN_DEBUG_SCRIPTS__`.
 * `page.route`→fetch-stub; `networkidle`/`waitForTimeout`→sleep; `page.locator`→`ft`.
 * Hardcoded `LoginApi__login`,`SiteMapApi__getSiteMap`,`menu-config`, login
 * pw `123456` preserved in conversion notes; app mock uses `nop/123`.
 * **Enabled branch not independently verified.**
 */
import { applyRouteStubs, sleep, type Ft } from './_ft';

const fluxEnabledSiteMapResponse = {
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
        id: 'flux-demo',
        displayName: 'Flux Demo',
        routePath: '/flux-demo',
        component: 'FLUX',
        hidden: false,
        meta: { sort: 7, schemaPath: '/data/flux-demo.json' },
      },
    ],
  },
};
const fluxEnabledMenuResponse = {
  home: '/dashboard',
  items: [
    {
      id: 'dashboard',
      titleKey: 'menu.dashboard',
      path: '/dashboard',
      icon: 'layout-dashboard',
      pageType: 'builtin',
      componentId: 'dashboard',
      sort: 1,
    },
    {
      id: 'flux-demo',
      title: 'Flux Demo',
      path: '/flux-demo',
      icon: 'sparkles',
      pageType: 'flux',
      schemaPath: '/data/flux-demo.json',
      sort: 7,
    },
  ],
};

export default async function checkLive2(ft: Ft) {
  const runDebug = await ft
    .evaluate<boolean>('window.__FLUX_RUN_DEBUG_SCRIPTS__ === true')
    .catch(() => false);
  if (!runDebug) return; // original `test.skip(!process.env.E2E_RUN_DEBUG_SCRIPTS, ...)`

  const BASE = await ft.evaluate<string>('window.location.origin'); // original `http://localhost:4173`; origin preferred

  await applyRouteStubs(ft, [
    ['/r/LoginApi__login', 200, { status: 0, data: { token: 'mock-token' } }],
    ['/r/SiteMapApi__getSiteMap', 200, fluxEnabledSiteMapResponse],
    ['/data/menu-config.json', 200, fluxEnabledMenuResponse],
  ]);

  await ft.goto(BASE + '/#/auth/login');
  await sleep(ft, 1000); // original waitForTimeout

  // original `input`.first + `input[type=password]` + `button[type=submit]`
  await ft.locator('input').first().waitFor('visible', { timeoutMs: 5000 });
  await ft.locator('input').first().fill('nop');
  await ft.locator('input[type="password"]').fill('123'); // original `123456`; apps/main mock `123`
  await ft.locator('button[type="submit"]').click();
  await sleep(ft, 2000);

  await ft.goto(BASE + '/#/flux-demo'); // original `goto(#/flux-demo)`; full nav OK here (not in-page flux-test bounce conflict)
  await sleep(ft, 3000);

  const data = await ft.evaluate<unknown>(`(function(){
    var crud = document.querySelector('.nop-crud'); if (!crud) return { error: 'no nop-crud' };
    var crudStyle = getComputedStyle(crud);
    var children = Array.from(crud.children).map(function (c) { var r = c.getBoundingClientRect(); var s = getComputedStyle(c); return { slot: c.getAttribute('data-slot') || ((c.className || '').substring(0, 30)), top: Math.round(r.top), bottom: Math.round(r.bottom), className: (c.className || '').substring(0, 60) }; });
    var fa = document.querySelector('[data-slot="form-actions"]'); var faInfo = null;
    if (fa) { var faRect = fa.getBoundingClientRect(); var faStyle = getComputedStyle(fa); var btns = Array.from(fa.children).map(function (b) { var rect = b.getBoundingClientRect(); return { text: (b.textContent || '').trim(), left: Math.round(rect.left), right: Math.round(rect.right), parentRight: Math.round(faRect.right) }; }); faInfo = { left: Math.round(faRect.left), right: Math.round(faRect.right), justifyContent: faStyle.justifyContent, display: faStyle.display, buttons: btns }; }
    return { crudClass: crud.className, crudStyle: { display: crudStyle.display, flexDirection: crudStyle.flexDirection, gap: crudStyle.gap }, gapBetweenQueryAndToolbar: children.length >= 2 ? children[1].top - children[0].bottom : 'N/A', children: children, formActions: faInfo };
  })()`);

  console.log('LIVE4173:' + JSON.stringify(data));
}
