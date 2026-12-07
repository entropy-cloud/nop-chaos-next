/**
 * Migrated from tests/e2e/diagnostic.spec.ts (Playwright).
 * Original `test.skip(!process.env.RUN_DIAGNOSTIC)` manual diagnostic;
 * hardcoded `BASE=localhost:4173`; live Chinese login; `page.content`;
 * `page.screenshot`; `page.getByLabel`. No real assertions. No `node:fs` in
 * flux-test specs; screenshots `ft.screenshot`, HTML `ft.evaluate`.
 * Gate `window.__FLUX_RUN_DIAGNOSTIC__`. **Enabled branch not verified.**
 */
import { sleep, type Ft } from './_ft';

export default async function diagnostic(ft: Ft) {
  const run = await ft
    .evaluate<boolean>('window.__FLUX_RUN_DIAGNOSTIC__ === true')
    .catch(() => false);
  if (!run) return; // original `test.skip(!process.env.RUN_DIAGNOSTIC, ...)`

  const BASE = await ft.evaluate<string>('window.location.origin'); // original `http://localhost:4173`; origin preferred
  // Login
  await ft.goto(BASE);
  await sleep(ft, 1500); // networkidle → stability
  // original `page.getByLabel('用户名')`/`page.getByLabel('密码')`; apps/main uses `#login-*`
  const userSel = await ft
    .evaluate<string | null>(
      `(function(){
    var l = Array.from(document.querySelectorAll('label')).find(function (x) { return /用户名/.test(x.textContent || ''); });
    return (l && (l.htmlFor || (l.querySelector('input') && l.querySelector('input').id))) || null;
  })()`,
    )
    .catch(() => null);
  const userSelector = userSel ? `#${userSel}` : '#login-username';
  const passSel = await ft
    .evaluate<string | null>(
      `(function(){
    var l = Array.from(document.querySelectorAll('label')).find(function (x) { return /密码/.test(x.textContent || ''); });
    return (l && (l.htmlFor || (l.querySelector('input') && l.querySelector('input').id))) || null;
  })()`,
    )
    .catch(() => null);
  const passSelector = passSel ? `#${passSel}` : '#login-password';
  await ft.locator(userSelector).fill('nop');
  await ft.locator(passSelector).fill('nop');
  await ft.evaluate(`(function(){
    var b = Array.from(document.querySelectorAll('button')).find(function (x) { return (x.textContent || '').trim() === '登录'; });
    if (b) b.click();
  })()`);
  await sleep(ft, 1500); // networkidle + waitForTimeout

  // Navigate to resource page
  await ft.goto(BASE + '/#/NopAuthResource-main');
  await sleep(ft, 2000); // networkidle + waitForTimeout

  // original `page.content()`; `page.screenshot`. No `node:fs`. `ft.screenshot`.
  const html1 = await ft.evaluate<string>('document.documentElement.outerHTML');
  await ft.screenshot({ fullPage: false }); // original `/tmp/diag-resource-1-loaded.png`; no node:fs in specs

  const checks: Record<string, boolean> = {};
  const selectorChecks = [
    '.nop-crud',
    '.nop-table',
    '[data-slot="crud-toolbar-main"]',
    '[data-slot="dialog-surface"]',
    '[data-slot="table-body"]',
    '[data-slot="table-row"]',
    '[data-slot="table-actions"]',
    '[data-slot="crud-query"]',
  ];
  for (const sel of selectorChecks)
    checks[sel] = await ft
      .locator(sel)
      .count()
      .then((c) => c > 0)
      .catch(() => false);
  // original Playwright `text=新增` / `text=刷新`; no `text=`. Use in-page text scan.
  checks['text=新增'] = await ft
    .evaluate<boolean>(`(function(){ return (document.body.innerText || '').includes('新增'); })()`)
    .catch(() => false);
  checks['text=刷新'] = await ft
    .evaluate<boolean>(`(function(){ return (document.body.innerText || '').includes('刷新'); })()`)
    .catch(() => false);

  console.log('=== Selector checks (page loaded) ===');
  for (const [sel, found] of Object.entries(checks)) console.log(`  ${sel}: ${found}`);

  // original `page.locator('button').filter({hasText}).first()`. no `.filter`. in-page scan + click.
  const addInfo = await ft
    .evaluate<{ count: number; html: string }>(
      `(function(){
    var re = /新增|Add|添加/; var btns = Array.from(document.querySelectorAll('button')); var b = btns.find(function (x) { return re.test((x.textContent || '').trim()); });
    return { count: btns.filter(function (x) { return re.test((x.textContent || '').trim()); }).length, html: b ? b.outerHTML : '' };
  })()`,
    )
    .catch(() => ({ count: 0, html: '' }));

  console.log(`\n=== 新增 button count: ${addInfo.count} ===`);
  if (addInfo.count > 0) {
    console.log(`Button HTML: ${addInfo.html}`);
    await ft.evaluate(
      `(function(){ var re=/新增|Add|添加/; var b=Array.from(document.querySelectorAll('button')).find(function(x){return re.test((x.textContent||'').trim());}); if (b) b.click(); })()`,
    );
    await sleep(ft, 2000);
    await ft.screenshot({ fullPage: false }); // original `/tmp/diag-resource-2-after-add.png`
    // dialog checks
    const dialogSels = [
      '[data-slot="dialog-surface"]',
      '[data-slot="dialog-content"]',
      '[data-slot="drawer-surface"]',
      '[data-slot="drawer-content"]',
      '[role="dialog"]',
      '.nop-modal',
      '.nop-dialog',
    ];
    for (const sel of dialogSels) {
      const count = await ft.locator(sel).count();
      console.log(`  ${sel}: count=${count}`);
    }
  }

  console.log('\n=== Full HTML snippet (page loaded) ===');

  console.log(html1.substring(0, 5000));
}
