/**
 * Migrated from tests/e2e/check-live.spec.ts (Playwright).
 * Original `test.skip(!process.env.E2E_RUN_DEBUG_SCRIPTS)` manual debug;
 * no real assertions in original. Flux-test runs in-page; no `process`.
 * Gate: `window.__FLUX_RUN_DEBUG_SCRIPTS__ === true`. **Enabled branch not
 * independently verified**; converted mapping: `page.route`→fetch-stub;
 * `networkidle`/`waitForTimeout`→`sleep`/retry; hardcoded `4173`→`origin()`
 * or `window.location.origin`. `page.locator`→`ft`. `page.evaluate`→`ft`.
 * Playwright `login`→ app login + `#login-*`.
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

export default async function checkLive(ft: Ft) {
  const runDebug = await ft
    .evaluate<boolean>('window.__FLUX_RUN_DEBUG_SCRIPTS__ === true')
    .catch(() => false);
  if (!runDebug) return; // original `test.skip(!process.env.E2E_RUN_DEBUG_SCRIPTS, ...)`

  await applyRouteStubs(ft, [
    ['/r/SiteMapApi__getSiteMap', 200, fluxEnabledSiteMapResponse],
    ['/data/menu-config.json', 200, fluxEnabledMenuResponse],
  ]);

  const BASE = await ft.evaluate<string>('window.location.origin');
  await ft.goto(BASE + '/#/auth/login'); // original hardcoded `http://localhost:4173/`; origin preferred
  await sleep(ft, 1500); // networkidle + waitForTimeout → stability

  // original Playwright `input[placeholder=Username/Password]`; app uses `#login-*`
  const needsLogin = await ft.evaluate<boolean>(
    "Boolean(document.querySelector('#login-username'))",
  );
  if (needsLogin) {
    await ft.locator('#login-username').fill('nop');
    await ft.locator('#login-password').fill('123');
    await ft.evaluate(
      `(function(){var b=document.querySelector('button[type=submit]');b&&b.click();})()`,
    );
    await sleep(ft, 2000);
  } else {
    // original `button:has-text("Sign in")`; no `has-text`. Click submit/登录 if present.
    await ft.evaluate(`(function(){
      var b = Array.from(document.querySelectorAll('button')).find(function (x) { return /Sign in|登录/.test((x.textContent || '').trim()); });
      if (b) b.click();
    })()`);
    await sleep(ft, 2000);
  }

  // navigate Flux Demo (bilingual)
  await ft.evaluate(`(function(){
    var b = Array.from(document.querySelectorAll('button')).find(function (x) { return (x.textContent || '').trim() === 'Flux Demo'; });
    if (b) b.click();
  })()`);
  await sleep(ft, 3000);

  const data = await ft.evaluate<unknown>(`(function(){
    var crud = document.querySelector('.nop-crud'); if (!crud) return { error: 'no nop-crud' };
    var crudRect = crud.getBoundingClientRect(); var crudStyle = getComputedStyle(crud);
    var children = Array.from(crud.children).map(function (c) { var r = c.getBoundingClientRect(); var s = getComputedStyle(c); return { slot: c.getAttribute('data-slot') || ((c.className || '').substring(0, 30)), top: Math.round(r.top), bottom: Math.round(r.bottom), mt: s.marginTop, mb: s.marginBottom, pt: s.paddingTop, pb: s.paddingBottom }; });
    var fa = document.querySelector('[data-slot="form-actions"]'); var faInfo = null;
    if (fa) { var faRect = fa.getBoundingClientRect(); var faStyle = getComputedStyle(fa); var btns = Array.from(fa.children).map(function (b) { return { text: (b.textContent || '').trim(), left: Math.round(b.getBoundingClientRect().left), right: Math.round(b.getBoundingClientRect().right) }; }); faInfo = { left: Math.round(faRect.left), right: Math.round(faRect.right), justifyContent: faStyle.justifyContent, display: faStyle.display, buttons: btns }; }
    return { crudClass: crud.className, crudStyle: { display: crudStyle.display, flexDirection: crudStyle.flexDirection, gap: crudStyle.gap }, gapBetweenQueryAndToolbar: children.length >= 2 ? children[1].top - children[0].bottom : 'N/A', children: children, formActions: faInfo };
  })()`);

  console.log('LIVE:' + JSON.stringify(data, null, 2));
}
