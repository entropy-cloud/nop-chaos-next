/**
 * Migrated from tests/e2e/lazy-loading.spec.ts (Playwright).
 * Flux lazy-loading + bundle-size checks. `page.route`→`applyRouteStubs`;
 * `page.request.get('/index.html')`→`ft.evaluate(fetch(...).text())`;
 * `page.evaluate`→`ft.evaluate`; `networkidle`→stability; `waitForTimeout`→
 * retry; Playwright `expect`→explicit checks. No `process`. No chained
 * locators. `__vitePreload` runtime-injected `modulepreload` distinction
 * preserved. Shared `pkg-flux-async-*` + `pkg-nop-chaos-flux`, heavy-renderer
 * denylist, assertion strength preserved.
 */
import { applyRouteStubs, origin, sleep, type Ft } from './_ft';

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

const HEAVY_LAZY_CHUNK_SOURCE =
  'assets\\/(?:vendor-echarts|vendor-recharts|vendor-three|pkg-flux-async-(?:chart-renderer|echarts-renderer|echarts-setup|esm|three-canvas)|pkg-ui-chart)';
const HEAVY_LAZY_CHUNK_PATTERN = new RegExp(HEAVY_LAZY_CHUNK_SOURCE, 'g');
const HEAVY_LAZY_CHUNK_TESTER = new RegExp(HEAVY_LAZY_CHUNK_SOURCE);

async function getAssetResources(ft: Ft): Promise<Array<{ name: string; transferSize: number }>> {
  return ft.evaluate<Array<{ name: string; transferSize: number }>>(`(function(){
    return performance.getEntriesByType('resource').map(function (e) { return { name: e.name, transferSize: e.transferSize || 0 }; });
  })()`);
}

async function mainContains(ft: Ft, text: string): Promise<boolean> {
  return ft.evaluate<boolean>(
    `(function(){ var m = document.querySelector('main') || document.querySelector('#main-content') || document.body; return (m.innerText || '').includes(${JSON.stringify(text)}); })()`,
  );
}
async function mainNotContains(ft: Ft, text: string): Promise<boolean> {
  return !(await mainContains(ft, text));
}

async function clickNamed(ft: Ft, name: string): Promise<void> {
  for (let i = 0; i < 60; i += 1) {
    if (
      await ft.evaluate<boolean>(
        `(function(){ var re=new RegExp(${JSON.stringify(name.replace(/[.*+?^${}()|[\]\\]/g, '\\$&'))},'i'); var b=Array.from(document.querySelectorAll('button')).find(function(x){return re.test((x.textContent||'').trim());}); if(!b)return false;b.click();return true;})()`,
      )
    )
      return;
    await sleep(ft, 300);
  }
  // original exact name `Flux Demo`. try exact.
  await ft.evaluate(
    `(function(){ var b=Array.from(document.querySelectorAll('button')).find(function(x){return (x.textContent||'').trim()==='Flux Demo';}); if(b)b.click(); })()`,
  );
}

async function waitHash(ft: Ft, re: RegExp, timeoutMs = 10_000): Promise<void> {
  const start = Date.now();
  while (Date.now() - start < timeoutMs) {
    if (re.test(await ft.evaluate<string>('window.location.hash'))) return;
    await sleep(ft, 300);
  }
  throw new Error(`hash timeout ${re}`);
}

async function waitMainContains(ft: Ft, text: string, timeoutMs = 10_000): Promise<void> {
  const start = Date.now();
  while (Date.now() - start < timeoutMs) {
    if (await mainContains(ft, text)) return;
    await sleep(ft, 300);
  }
  throw new Error(`main missing ${text}`);
}

async function login(ft: Ft): Promise<void> {
  await applyRouteStubs(ft, [
    ['/r/SiteMapApi__getSiteMap', 200, fluxEnabledSiteMapResponse],
    ['/data/menu-config.json', 200, fluxEnabledMenuResponse],
  ]);
  await ft.addInitScript('window.__FLUX_DEVTOOLS__ = true;');
  await ft.goto(origin() + '/#/auth/login');
  await sleep(ft, 1200);
  const needsLogin = await ft.evaluate<boolean>(
    "Boolean(document.querySelector('#login-username'))",
  );
  if (needsLogin) {
    await ft.locator('#login-username').fill('nop');
    await ft.locator('#login-password').fill('123');
    await ft.evaluate(
      `(function(){var b=document.querySelector('button[type=submit]');b&&b.click();})()`,
    );
    await sleep(ft, 1500);
  }
  await sleep(ft, 1000); // original networkidle
  // original beforeEach `waitForRouteRegistration(page,'Flux Demo')`
  for (let i = 0; i < 50; i += 1) {
    if (
      await ft.evaluate<boolean>(
        `(function(){return Array.from(document.querySelectorAll('button')).some(function(x){return (x.textContent||'').trim()==='Flux Demo';});})()`,
      )
    )
      break;
    await sleep(ft, 300);
  }
}

export default async function lazyLoading(ft: Ft) {
  await login(ft);

  // ---- Flux lazy loading optimization ----
  // case 1: index.html eager graph has flux engine + no heavy renderer libs.
  await login(ft); // per-test isolation
  const html = await ft.evaluate<string>(
    `(async function(){ var r = await fetch(${JSON.stringify(origin() + '/index.html')}); return await r.text(); })()`,
  ); // original `page.request.get('/index.html')`
  const eagerEngineRefs = html.match(/assets\/pkg-nop-chaos-flux-[^"']*\.js/g) ?? [];
  if (eagerEngineRefs.length !== 1)
    throw new Error(`eagerEngineRefs ${eagerEngineRefs.length} != 1`);
  const forbiddenEagerRefs = html.match(HEAVY_LAZY_CHUNK_PATTERN) ?? [];
  if (forbiddenEagerRefs.length !== 0)
    throw new Error(`forbidden eager ${JSON.stringify(forbiddenEagerRefs)}`);

  // case 2: Flux route renders seeded schema + no heavy implementation chunk newly loaded
  await login(ft);
  const resourcesBeforeRoute = new Set((await getAssetResources(ft)).map((r) => r.name));
  if (![...resourcesBeforeRoute].some((name) => /\/assets\/pkg-nop-chaos-flux-.*\.js$/.test(name)))
    throw new Error('flux engine not preloaded');
  await clickNamed(ft, 'Flux Demo');
  await waitHash(ft, /\/flux-demo$/);
  await waitMainContains(ft, 'Current Flux schemaPath: /data/flux-demo.json');
  await waitMainContains(ft, 'Flux JSON CRUD Demo');
  await waitMainContains(ft, 'Query: none');
  await waitMainContains(ft, 'Alice');
  if (!(await mainNotContains(ft, '500'))) throw new Error('main contains 500');
  const newlyLoadedHeavyChunks = (await getAssetResources(ft))
    .map((r) => r.name)
    .filter((name) => HEAVY_LAZY_CHUNK_TESTER.test(name) && !resourcesBeforeRoute.has(name));
  if (newlyLoadedHeavyChunks.length !== 0)
    throw new Error(`new heavy ${JSON.stringify(newlyLoadedHeavyChunks)}`);

  // ---- Bundle size validation ----
  // case 3: main entry chunk small (original transferSize < 50 KiB)
  await login(ft);
  const mainEntryChunk = await ft.evaluate<{ name?: string; transferSize?: number } | undefined>(
    `(function(){ return performance.getEntriesByType('resource').find(function (e) { return e.name && e.name.includes('host-entry'); }); })()`,
  );
  if (mainEntryChunk === undefined) throw new Error('mainEntryChunk undefined');
  const chunkSize = mainEntryChunk.transferSize ?? 0;
  console.log(`Main entry chunk size: ${(chunkSize / 1024).toFixed(2)} KB`);
  if (!(chunkSize < 50 * 1024)) throw new Error(`main entry chunk ${chunkSize} !< 50 KiB`);

  // case 4: chunk splitting strategy
  await login(ft);
  await ft.goto(origin() + '/#/dashboard');
  await sleep(ft, 1200); // original networkidle + goto
  const allChunks = await ft.evaluate<Array<{ name: string; size: number }>>(`(function(){
    return performance.getEntriesByType('resource').filter(function (e) { return e.name.endsWith('.js') && e.name.includes('/assets/'); }).map(function (e) { return { name: e.name, size: e.transferSize || 0 }; });
  })()`);
  const vendorChunks = allChunks.filter((c) => c.name.includes('vendor-'));
  const hostChunks = allChunks.filter((c) => c.name.includes('host-'));
  const routeChunks = allChunks.filter(
    (c) =>
      c.name.includes('page-') ||
      /\/assets\/(dashboard|ai-workbench|flow-editor|settings|help|guide|management|data-management)-/i.test(
        c.name,
      ) ||
      /\/assets\/page-secondary-/i.test(c.name) ||
      /\/assets\/(?:AppShell|shell-core)-/i.test(c.name),
  );
  console.log(`Vendor chunks: ${vendorChunks.length}`);
  console.log(`Host chunks: ${hostChunks.length}`);
  console.log(`Route chunks: ${routeChunks.length}`);
  if (vendorChunks.length <= 0) throw new Error('no vendor chunks');
  if (hostChunks.length <= 0) throw new Error('no host chunks');
  if (routeChunks.length < 0) throw new Error('routeChunks check'); // original `>=0`, vacuously true preserved
  const largestVendorChunk = vendorChunks.reduce((max, c) => (c.size > max.size ? c : max));
  console.log(
    `Largest vendor chunk: ${largestVendorChunk.name} (${(largestVendorChunk.size / 1024).toFixed(2)} KB)`,
  );
  if (!(largestVendorChunk.size > 0)) throw new Error('largest vendor chunk size !>0');
}
