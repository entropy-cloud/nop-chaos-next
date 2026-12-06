/**
 * Migrated from tests/e2e/check-btn-pos.spec.ts (Playwright).
 * Manual layout probe for `[data-slot="form-actions"]` (no assertions upstream;
 * emits measurements). `page.route` → fetch-stub; networkidle/waitForTimeout
 * → stability + retry.
 */
import { applyRouteStubs, login, sleep, type Ft } from './_ft';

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

export default async function checkBtnPos(ft: Ft) {
  await applyRouteStubs(ft, [
    ['/r/SiteMapApi__getSiteMap', 200, fluxEnabledSiteMapResponse],
    ['/data/menu-config.json', 200, fluxEnabledMenuResponse],
  ]);
  await login(ft, 'nop', '123');
  await sleep(ft, 1500);
  // click Flux Demo
  await ft.locator('button', { timeoutMs: 15_000 }).waitFor('attached');
  await ft.evaluate(`(function(){
    var b = Array.from(document.querySelectorAll('button')).find(function(x){return (x.textContent||'').trim()==='Flux Demo';});
    if (b) b.click();
  })()`);
  await sleep(ft, 2000);

  const data = await ft.evaluate<unknown>(`(function(){
    var fa = document.querySelector('[data-slot="form-actions"]');
    if (!fa) return { error: 'no form-actions' };
    var faRect = fa.getBoundingClientRect();
    var faStyle = getComputedStyle(fa);
    var chain = []; var el = fa.parentElement;
    while (el && chain.length < 8) {
      var r = el.getBoundingClientRect(); var s = getComputedStyle(el);
      chain.push({ tag: el.tagName, className: (el.className||'').substring(0,80),
        rect: { left: Math.round(r.left), right: Math.round(r.right), width: Math.round(r.width) },
        display: s.display, justifyContent: s.justifyContent, paddingLeft: s.paddingLeft, paddingRight: s.paddingRight });
      el = el.parentElement;
    }
    var children = Array.from(fa.children).map(function(c){
      var r = c.getBoundingClientRect();
      return { tag: c.tagName, text: (c.textContent||'').trim(), rect: { left: Math.round(r.left), right: Math.round(r.right), width: Math.round(r.width) } };
    });
    return { faRect: { left: Math.round(faRect.left), right: Math.round(faRect.right), width: Math.round(faRect.width) },
      faStyle: { display: faStyle.display, justifyContent: faStyle.justifyContent, gap: faStyle.gap }, children: children, parentChain: chain };
  })()`);
  // original had no assertion; keep as measurement (honest no-op) but verify form-actions exists.
  if (data && typeof data === 'object' && 'error' in (data as Record<string, unknown>)) {
    throw new Error('no form-actions on Flux Demo page');
  }

  console.log('BUTTON_POS:' + JSON.stringify(data));
}
