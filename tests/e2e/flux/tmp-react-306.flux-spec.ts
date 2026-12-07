/**
 * Migrated from tests/e2e/tmp-react-306.spec.ts (Playwright).
 * Original `test.skip(!PLAYWRIGHT_LIVE_MENU_URL)` repro; `page.on('console')`
 * + `page.on('pageerror')` logs; `networkidle`; `waitForTimeout`; no real
 * assertions. No `process`; gate `window.__FLUX_TMP_REACT_306_URL__`.
 * Flux-test `errors()` for kernel-tracked page errors; `__FLUX_TEST_ERRORS__`
 * for recorded console/uncaught. `page.url`→`ft.evaluate(location...)`.
 * Body `ft.evaluate`, not Playwright `locator.innerText`. **Gated repro,
 * enabled branch not verified.**
 */
import { sleep, type Ft } from './_ft';

export default async function tmpReact306(ft: Ft) {
  const liveMenuBaseUrl = await ft
    .evaluate<string>('window.__FLUX_TMP_REACT_306_URL__ || ""')
    .catch(() => '');
  if (!liveMenuBaseUrl) return; // original `test.skip(!liveMenuBaseUrl, ...)`; original env `PLAYWRIGHT_LIVE_MENU_URL`

  const liveUsername = 'admin'; // original `PLAYWRIGHT_LIVE_USERNAME ?? admin`
  const livePassword = '123456'; // original `PLAYWRIGHT_LIVE_PASSWORD ?? 123456`

  await ft.goto(liveMenuBaseUrl.replace(/\/$/, '') + '/auth/login'); // original `networkidle`
  await sleep(ft, 1500);
  await ft.locator('#login-username').fill(liveUsername);
  await ft.locator('#login-password').fill(livePassword);

  console.log(`[login-body] ${await ft.evaluate<string>('document.body.innerText || ""')}`);
  await ft.evaluate(`(function(){
    var re = /sign in|登录/i; var b = Array.from(document.querySelectorAll('button')).find(function (x) { return re.test((x.textContent || '').trim()); });
    if (b) b.click();
  })()`);
  await sleep(ft, 2000); // original `networkidle`

  // Primary navigation + dashboard + more-actions readiness
  await ft
    .locator(
      '[role="navigation"][aria-label="Primary navigation"], nav[aria-label="Primary navigation"], nav',
    )
    .waitFor('visible');
  await ft.evaluate(`(function(){
    var nav = document.querySelector('[role="navigation"][aria-label="Primary navigation"]') || document.querySelector('nav[aria-label="Primary navigation"]') || document.querySelector('nav'); if (!nav) return;
    var b = Array.from(nav.querySelectorAll('button')).find(function (x) { return /dashboard|仪表盘/i.test((x.textContent || '').trim()); });
    if (b) b.click();
  })()`);
  await ft.evaluate(
    `(function(){ var re=/more actions|更多操作/i; var b=Array.from(document.querySelectorAll('button')).find(function(x){return re.test((x.textContent||'').trim());}); })()`,
  );
  await sleep(ft, 2000); // original waitForTimeout(2000)

  console.log(`[url] ${await ft.evaluate<string>('window.location.href')}`);

  console.log(`[body] ${await ft.evaluate<string>('document.body.innerText || ""')}`);

  // Page-error console repro output (no original hard assertion).
  const recorded = await ft
    .evaluate<Array<{ kind?: string; message?: string; type?: string }>>(
      '(window.__FLUX_TEST_ERRORS__ || []).slice(0, 50)',
    )
    .catch(() => [] as Array<{ kind?: string; message?: string; type?: string }>);
  for (const entry of recorded) {
    console.log(`[recorded:${entry.type ?? entry.kind ?? 'error'}] ${entry.message ?? ''}`);
  }
  if (typeof ft.errors === 'function') {
    for (const err of ft.errors()) console.log(`[kernel-error] ${err.kind} ${err.message}`);
  }
}
