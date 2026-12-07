/**
 * Migrated from tests/e2e/crud-index-column.spec.ts (Playwright).
 * Requires flux-prototype server `http://127.0.0.1:4177`; run flux-test with
 * `--base-url http://127.0.0.1:4177`. NOT in mock-4175 `--dir`.
 * No Playwright; no chained locators; no `elementHandle`; no `networkidle` /
 * `waitForTimeout`. `waitForTimeout(800)`→retry. Separate `test`→sequential
 * `ft.test` (repo `Ft.test`). No `process`.
 *
 * Source schema `prototypes/flux-demo/pages/system/products.json` `crud`
 * `loadAction.dependsOn`; `x:extends`. `invalid-reaction-deps` only if a clean
 * prototype repro shows `loadAction.dependsOn` missing/empty; it is present.
 */
import { sleep, type Ft } from './_ft';

const PROTO_BASE_URL = 'http://127.0.0.1:4177';

async function protoLogin(ft: Ft): Promise<void> {
  await ft.goto(PROTO_BASE_URL + '/#/auth/login');
  await sleep(ft, 1200);
  const needsLogin = await ft.evaluate<boolean>(
    "Boolean(document.querySelector('#login-username'))",
  );
  if (needsLogin) {
    await ft.locator('#login-username', { timeoutMs: 10_000 }).fill('proto');
    const hasPw = await ft.evaluate<boolean>('Boolean(document.querySelector("#login-password"))');
    if (hasPw) await ft.locator('#login-password', { timeoutMs: 10_000 }).fill('123');
    await ft.evaluate(
      `(function(){const b=document.querySelector('button[type=submit]');b&&b.click();})()`,
    );
    await sleep(ft, 1200);
  }
}

async function navigateToProducts(ft: Ft): Promise<void> {
  await protoLogin(ft);
  // 系统管理
  let ok = await ft.evaluate<boolean>(`(function(){
    var nav = document.querySelector('[role="navigation"][aria-label="Primary navigation"]') || document.querySelector('nav[aria-label="Primary navigation"]') || document.querySelector('nav');
    var root = nav || document;
    var b = Array.from(root.querySelectorAll('button')).find(function (x) { return (x.textContent || '').trim() === '系统管理'; });
    if (!b) return false; b.click(); return true;
  })()`);
  if (!ok) throw new Error('nav 系统管理 not found');
  await sleep(ft, 500);
  // 产品管理
  for (let i = 0; i < 30; i += 1) {
    ok = await ft.evaluate<boolean>(`(function(){
      var nav = document.querySelector('[role="navigation"][aria-label="Primary navigation"]') || document.querySelector('nav[aria-label="Primary navigation"]') || document.querySelector('nav');
      var root = nav || document;
      var b = Array.from(root.querySelectorAll('button')).find(function (x) { return (x.textContent || '').trim() === '产品管理'; });
      if (!b) return false; b.click(); return true;
    })()`);
    if (ok) break;
    await sleep(ft, 300);
  }
  if (!ok) throw new Error('nav 产品管理 not found');
  // 无线蓝牙耳机
  for (let i = 0; i < 60; i += 1) {
    const ready = await ft.evaluate<boolean>(
      `(function(){ return (document.body.innerText || '').includes('无线蓝牙耳机'); })()`,
    );
    if (ready) break;
    await sleep(ft, 300);
  }
  await sleep(ft, 800);
}

async function text(ft: Ft, selector: string): Promise<string> {
  return ft
    .locator(selector)
    .text()
    .catch(() => '');
}

// ---------- case 1 ----------
async function sequenceAcrossPages(ft: Ft): Promise<void> {
  await navigateToProducts(ft);
  const CELLS = "[data-slot='crud-table'] .nop-table tbody td[data-slot='table-index-cell']";

  // page1
  for (let i = 0; i < 30; i += 1) {
    if ((await ft.locator(CELLS).count()) === 10) break;
    await sleep(ft, 300);
  }
  const first1 = await text(ft, CELLS); // `.first().text()`
  // `.first()`/`.nth()`
  const page1first = await ft.locator(CELLS).first().text();
  const page1nth9 = await ft.locator(CELLS).nth(9).text();
  if (page1first.trim() !== '1') throw new Error(`page1 first ${page1first}`);
  if ((await ft.locator(CELLS).count()) !== 10)
    throw new Error(`page1 count ${await ft.locator(CELLS).count()}`);
  if (page1nth9.trim() !== '10') throw new Error(`page1 nth9 ${page1nth9}`);
  void first1;

  // next page button
  const nextClicked = await ft.evaluate<boolean>(`(function(){
    var pag = document.querySelector("[data-slot='pagination']"); if (!pag) return false;
    var next = Array.from(pag.querySelectorAll("[aria-label='Next'], [aria-label='下一页']")).find(function () { return true; });
    if (!next) return false; next.click(); return true;
  })()`);
  if (!nextClicked) throw new Error('next button not found');

  // **full page2 readiness**: count===5 && first==='11' && last==='15', not only first==='11'
  let ready = false;
  for (let i = 0; i < 30; i += 1) {
    const c = await ft.locator(CELLS).count();
    const f = c > 0 ? (await ft.locator(CELLS).first().text()).trim() : '';
    const l = c > 0 ? (await ft.locator(CELLS).last().text()).trim() : '';
    if (c === 5 && f === '11' && l === '15') {
      ready = true;
      break;
    }
    await sleep(ft, 300);
  }
  if (!ready) throw new Error(`page2 not ready count=${await ft.locator(CELLS).count()}`);
  if ((await ft.locator(CELLS).nth(4).text()).trim() !== '15') throw new Error('page2 nth4 != 15');
}

// ---------- case 2 ----------
async function checkboxCentered(ft: Ft): Promise<void> {
  await navigateToProducts(ft);
  const headerSel = "[data-slot='crud-table'] .nop-table thead [data-slot='table-select-column']";
  const cellSel = "[data-slot='crud-table'] .nop-table tbody [data-slot='table-select-cell']";
  await ft.locator(headerSel).first().waitFor('visible');
  await ft.locator(cellSel).first().waitFor('visible');

  const centered = await ft.evaluate<{
    thTextAlign: string;
    checkboxRect: { left: number; width: number } | null;
    thRect: { left: number; width: number };
  }>(`(function(){
    var el = document.querySelector(${JSON.stringify(headerSel)}); if (!el) throw new Error('no header');
    var cs = getComputedStyle(el); var cb = el.querySelector('[data-slot="checkbox"]');
    return { thTextAlign: cs.textAlign, checkboxRect: cb ? cb.getBoundingClientRect() : null, thRect: el.getBoundingClientRect() };
  })()`);
  if (centered.thTextAlign !== 'center') throw new Error(`textAlign ${centered.thTextAlign}`);
  if (centered.checkboxRect) {
    const offset = Math.abs(
      centered.checkboxRect.left +
        centered.checkboxRect.width / 2 -
        (centered.thRect.left + centered.thRect.width / 2),
    );
    if (offset >= 4) throw new Error(`checkbox offset ${offset}`);
  }

  // header vs body checkbox horizontal alignment; `elementHandle` → single-page evaluate
  const alignment = await ft.evaluate<{
    headerCenterX: number;
    bodyCenterX: number;
    delta: number;
  } | null>(`(function(){
    var th = document.querySelector(${JSON.stringify(headerSel)}); var td = document.querySelector(${JSON.stringify(cellSel)}); if (!th || !td) return null;
    var thCb = th.querySelector('[data-slot="checkbox"]'); var tdCb = td.querySelector('[data-slot="checkbox"]'); if (!thCb || !tdCb) return null;
    var tb = thCb.getBoundingClientRect(); var db = tdCb.getBoundingClientRect();
    return { headerCenterX: (tb.left + tb.right) / 2, bodyCenterX: (db.left + db.right) / 2, delta: Math.abs((tb.left + tb.right) / 2 - (db.left + db.right) / 2) };
  })()`);
  if (alignment && alignment.delta >= 1) throw new Error(`alignment delta ${alignment.delta}`);
}

// ---------- case 3 ----------
async function paginationLayout(ft: Ft): Promise<void> {
  await navigateToProducts(ft);
  const barSel = "[data-slot='table-pagination']";
  await ft.locator(barSel).waitFor('visible', { timeoutMs: 10_000 });
  const info = await ft.evaluate<{
    display: string;
    justifyContent: string;
    pageLinks: Array<string | null>;
    summaryText: string | null;
  }>(`(function(){
    var el = document.querySelector(${JSON.stringify(barSel)}); if (!el) throw new Error('no bar');
    var cs = getComputedStyle(el);
    var items = Array.from(el.querySelectorAll('*')).filter(function (n) {
      var t = ((n.textContent ?? '')).trim();
      return (/条，共\\s*\\d+\\s*条$/.test(t) || /of\\s*\\d+$/.test(t)) && n.tagName !== 'SPAN';
    });
    var pageLinks = el.querySelectorAll('[data-slot="pagination-link"]');
    return { display: cs.display, justifyContent: cs.justifyContent, pageLinks: Array.from(pageLinks).map(function (a) { return (a.textContent || '').trim(); }), summaryText: items[0] ? ((items[0].textContent || '').trim()) : null };
  })()`);
  if (info.display !== 'flex') throw new Error(`display ${info.display}`);
  if (info.justifyContent !== 'space-between')
    throw new Error(`justifyContent ${info.justifyContent}`);
  if (!info.pageLinks.includes('1')) throw new Error(`no link 1`);
  if (!info.pageLinks.includes('2')) throw new Error(`no link 2`);
  if (!(info.summaryText ?? '').match(/1-10 条，共 15 条/))
    throw new Error(`summary ${info.summaryText}`);
}

export default async function crudIndexColumn(ft: Ft) {
  await sequenceAcrossPages(ft);
  await checkboxCentered(ft);
  await paginationLayout(ft);
}
