/**
 * Migrated from tests/e2e/flux-screenshot.spec.ts (Playwright, originally test.skip).
 * Diagnostic-only CRUD layout analysis; NOT a CI gate (original was skipped:
 * "analysis script too slow for CI"). Returns structured info; no file writes.
 *
 * page.route replacement: fetch-wrapping injected via ft.addInitScript to stub
 * SiteMapApi__getSiteMap + /data/menu-config.json.
 *
 * Prereqs: apps/main/dist built and served on 127.0.0.1:4175.
 */

interface FtLocator {
  waitFor(state?: 'attached' | 'visible' | 'hidden', opts?: { timeoutMs?: number }): Promise<void>;
  fill(value: string): Promise<void>;
  click(): Promise<void>;
}

interface Ft {
  addInitScript(source: string): Promise<void>;
  goto(url: string): Promise<void>;
  evaluate<T = unknown>(expression: string): Promise<T>;
  locator(selector: string, options?: { timeoutMs?: number }): FtLocator;
  getByRole(role: string, options?: { name?: RegExp }): FtLocator;
}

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

const inject = `(() => {
  const siteMap = ${JSON.stringify(fluxEnabledSiteMapResponse)};
  const menu = ${JSON.stringify(fluxEnabledMenuResponse)};
  const _f = window.fetch;
  window.fetch = function (url, init) {
    const u = String(url && url.url || url || '');
    if (u.includes('SiteMapApi__getSiteMap')) return Promise.resolve(new Response(JSON.stringify(siteMap), { status: 200, headers: { 'Content-Type': 'application/json' } }));
    if (u.includes('/data/menu-config.json')) return Promise.resolve(new Response(JSON.stringify(menu), { status: 200, headers: { 'Content-Type': 'application/json' } }));
    return _f.apply(this, arguments);
  };
})();`;

export default async function fluxScreenshot(ft: Ft) {
  await ft.addInitScript(inject);
  await ft.goto('http://127.0.0.1:4175/#/auth/login');
  const needsLogin = await ft.evaluate<boolean>(
    'Boolean(document.querySelector("#login-username"))',
  );
  if (needsLogin) {
    await ft.locator('#login-username', { timeoutMs: 10_000 }).fill('nop');
    await ft.locator('#login-password', { timeoutMs: 10_000 }).fill('123');
    await ft.evaluate(
      `(function(){const b=document.querySelector('button[type=submit]');b&&b.click();})()`,
    );
    await ft.locator('#login-username', { timeoutMs: 15_000 }).waitFor('hidden');
    await ft.locator('button', { timeoutMs: 15_000 }).waitFor('attached');
  }
  for (let i = 0; i < 60; i += 1) {
    const ok = await ft.evaluate<boolean>(
      `(function(){const b=Array.from(document.querySelectorAll('button')).find((x)=>(x.textContent||'').trim()==='Flux Demo');if(!b)return false;b.click();return true;})()`,
    );
    if (ok) break;
    await ft
      .locator('#__never__', { timeoutMs: 500 })
      .waitFor('attached')
      .catch(() => undefined);
  }
  await ft
    .locator('.nop-crud', { timeoutMs: 15_000 })
    .waitFor('visible')
    .catch(() => undefined);

  return ft.evaluate(`(function(){
    const main = document.querySelector('main, [role=main], #main-content');
    const crud = document.querySelector('.nop-crud');
    const cs = (el) => (el ? window.getComputedStyle(el) : null);
    const s = cs(crud);
    return {
      mainText: main ? (main.textContent || '').slice(0, 2000) : '',
      nopCrudCount: document.querySelectorAll('.nop-crud').length,
      nopPrefixCount: document.querySelectorAll('[class*="nop-"]').length,
      crudRoot: crud ? {
        className: crud.className,
        display: s.display, flexDirection: s.flexDirection, gap: s.gap,
        children: Array.from(crud.children).map((c) => {
          const r = c.getBoundingClientRect(); const ccs = window.getComputedStyle(c);
          return { tag: c.tagName, dataSlot: c.getAttribute('data-slot') || '', top: Math.round(r.top), bottom: Math.round(r.bottom), mt: ccs.marginTop, mb: ccs.marginBottom, pt: ccs.paddingTop, pb: ccs.paddingBottom };
        }),
      } : null,
      query: (function(){ const q = document.querySelector('.nop-crud-query'); if (!q) return null; const qs = window.getComputedStyle(q); return { className: q.className, padding: qs.padding, marginBottom: qs.marginBottom }; })(),
    };
  })()`);
}
