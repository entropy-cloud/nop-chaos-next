/**
 * Migrated from tests/e2e/master-detail-dialogs.spec.ts (Playwright).
 * 6 cases: address dialog body/footer padding; logistics select stays open +
 * >=3 options + pick; logistics date editable + fill; cancel/reopen;
 * confirm removes SF Express + no leftover + back-to-list unsaved confirm
 * cancel; native-dialog regression (alert/confirm/prompt patched + recorded).
 * No Playwright; no chained locators; no `.filter({has})`; no
 * `waitForTimeout`; `waitForTimeout(500)`→retry; `page.on('dialog')`→
 * `addInitScript` native-dialog patching; bilingual matching; preserve
 * original assertion strength. (Browser-native `beforeunload` needs runner
 * `Page.javascriptDialogOpening`, not claimed here.)
 */
import { login, sleep, origin, type Ft } from './_ft';

const NATIVE_DIALOG_INIT = `(function(){
  window.__nativeDialogs = window.__nativeDialogs || [];
  window.alert = function (message) { window.__nativeDialogs.push({ type: 'alert', message: String(message || '') }); };
  window.confirm = function (message) { window.__nativeDialogs.push({ type: 'confirm', message: String(message || '') }); return false; };
  window.prompt = function (message) { window.__nativeDialogs.push({ type: 'prompt', message: String(message || '') }); return null; };
})();`;

/** Click first `button,[role=button]` whose trimmed text matches `namePattern`. `scopeSelector` optional. */
async function clickMatching(
  ft: Ft,
  namePatternSource: string,
  scopeSelector = 'body',
  timeoutMs = 10_000,
): Promise<void> {
  const start = Date.now();
  while (Date.now() - start < timeoutMs) {
    const ok = await ft.evaluate<boolean>(`(function(){
      var re = new RegExp(${JSON.stringify(namePatternSource)}, 'i');
      var root = document.querySelector(${JSON.stringify(scopeSelector)}) || document;
      var btns = Array.from(root.querySelectorAll('button, [role="button"]'));
      var b = btns.find(function (x) { return re.test((x.textContent || '').trim()); });
      if (!b) return false; b.click(); return true;
    })()`);
    if (ok) return;
    await sleep(ft, 300);
  }
  throw new Error(`button matching ${namePatternSource} not found`);
}

async function navigateToDetail(ft: Ft): Promise<void> {
  await login(ft, 'nop', '123');
  // apps/main `Master Detail` / `主子表示例`
  let clicked = false;
  for (let i = 0; i < 30; i += 1) {
    clicked = await ft.evaluate<boolean>(`(function(){
      var b = Array.from(document.querySelectorAll('button')).find(function (x) { return (x.textContent || '').trim() === 'Master Detail' || (x.textContent || '').trim() === '主子表示例'; });
      if (!b) return false; b.click(); return true;
    })()`);
    if (clicked) break;
    await sleep(ft, 300);
  }
  if (!clicked) await ft.goto(origin() + '/#/data-management/master-detail');
  await sleep(ft, 1200);
  // first row View / 查看 (flat; no chained `.first().getByRole`)
  await ft.locator('main tbody tr', { timeoutMs: 15_000 }).waitFor('visible');
  await clickMatching(ft, 'View|查看', 'main tbody tr');
  await sleep(ft, 1000);
  const hash = await ft.evaluate<string>('window.location.hash');
  if (!/\/data-management\/master-detail\/1001$/.test(hash))
    throw new Error(`unexpected hash ${hash}`);
}

async function waitCond(
  ft: Ft,
  expr: string,
  timeoutMs = 10_000,
  label = 'condition',
): Promise<void> {
  const start = Date.now();
  while (Date.now() - start < timeoutMs) {
    if (await ft.evaluate<boolean>(expr)) return;
    await sleep(ft, 300);
  }
  throw new Error(`waitCond timeout: ${label}`);
}

async function logisticsCardContainsSfExpress(ft: Ft): Promise<boolean> {
  return ft.evaluate<boolean>(`(function(){
    var card = Array.from(document.querySelectorAll('[data-slot="card"]')).find(function (c) { return /Logistics|物流/i.test(c.textContent || ''); });
    return card ? (card.textContent || '').includes('SF Express') : false;
  })()`);
}

async function openDeleteLogisticsConfirm(ft: Ft): Promise<void> {
  // getLogisticsCard `.filter({has})`.first() → in-page find; no chained locator
  let cardFound = false;
  for (let i = 0; i < 30; i += 1) {
    cardFound = await logisticsCardContainsSfExpress(ft);
    if (cardFound) break;
    await sleep(ft, 300);
  }
  if (!cardFound) throw new Error('logistics card with SF Express not found');
  // Delete button inside logistics card
  const del = await ft.evaluate<boolean>(`(function(){
    var card = Array.from(document.querySelectorAll('[data-slot="card"]')).find(function (c) { return /Logistics|物流/i.test(c.textContent || '') && (c.textContent || '').includes('SF Express'); });
    if (!card) return false;
    var b = Array.from(card.querySelectorAll('button, [role="button"]')).find(function (x) { return /Delete|删除/i.test((x.textContent || '').trim()); });
    if (!b) return false; b.click(); return true;
  })()`);
  if (!del) throw new Error('delete logistics button not found');
  await waitCond(
    ft,
    `(function(){ return !!document.querySelector('[role="alertdialog"][data-open]'); })()`,
    10_000,
    'confirm visible',
  );
  await waitCond(
    ft,
    `(function(){ var d=document.querySelector('[role="alertdialog"][data-open]'); return d ? /Delete this logistics record\\?|删除.*物流/i.test(d.textContent || '') : false; })()`,
    10_000,
    'confirm message',
  );
}

/** `confirmDialog.getByRole(...).click()` scoped to open alertdialog, no chained. */
async function clickInConfirm(ft: Ft, namePatternSource: string): Promise<void> {
  const ok = await ft.evaluate<boolean>(`(function(){
    var re = new RegExp(${JSON.stringify(namePatternSource)}, 'i');
    var d = document.querySelector('[role="alertdialog"][data-open]'); if (!d) return false;
    var b = Array.from(d.querySelectorAll('button, [role="button"]')).find(function (x) { return re.test((x.textContent || '').trim()); });
    if (!b) return false; b.click(); return true;
  })()`);
  if (!ok) throw new Error(`confirm button matching ${namePatternSource} not found`);
}

async function alertDialogCount(ft: Ft): Promise<number> {
  return ft.locator('[role="alertdialog"][data-open]').count();
}

async function assertNoNativeDialogs(ft: Ft): Promise<void> {
  const dialogs = await ft.evaluate<Array<{ type: string; message: string }>>(
    'window.__nativeDialogs || []',
  );
  if (dialogs.length !== 0) throw new Error(`native dialogs: ${JSON.stringify(dialogs)}`);
}

// ---- cases ----

async function addressBodyPadding(ft: Ft): Promise<void> {
  await navigateToDetail(ft);
  await clickMatching(ft, 'Add Address|新增地址');
  await ft.locator('[data-slot="dialog-content"]').waitFor('visible');
  await ft.locator('[data-slot="dialog-content"] [data-slot="dialog-body"]').waitFor('visible');
  const bodyPadding = await ft.evaluate<{
    top: number;
    right: number;
    bottom: number;
    left: number;
  }>(`(function(){
    var body = document.querySelector('[data-slot="dialog-content"] [data-slot="dialog-body"]'); if (!body) throw new Error('no dialog-body');
    var style = getComputedStyle(body); var px = function (v) { return parseFloat(v); };
    return { top: px(style.paddingTop), right: px(style.paddingRight), bottom: px(style.paddingBottom), left: px(style.paddingLeft) };
  })()`);
  if (
    bodyPadding.top <= 0 ||
    bodyPadding.right <= 0 ||
    bodyPadding.bottom <= 0 ||
    bodyPadding.left <= 0
  ) {
    throw new Error(`body padding ${JSON.stringify(bodyPadding)}`);
  }
  // first input inside dialog-body; no chained `.locator('input').first()`
  await ft
    .locator('[data-slot="dialog-content"] [data-slot="dialog-body"] input')
    .first()
    .waitFor('visible');
  const inputOffset = await ft.evaluate<{ offsetLeft: number; offsetTop: number }>(`(function(){
    var input = document.querySelector('[data-slot="dialog-content"] [data-slot="dialog-body"] input'); if (!input) throw new Error('no input');
    var body = input.closest('[data-slot="dialog-body"]'); if (!body) throw new Error('no body');
    var bodyRect = body.getBoundingClientRect(); var inputRect = input.getBoundingClientRect();
    return { offsetLeft: inputRect.left - bodyRect.left, offsetTop: inputRect.top - bodyRect.top };
  })()`);
  if (inputOffset.offsetLeft <= 0 || inputOffset.offsetTop <= 0)
    throw new Error(`input offset ${JSON.stringify(inputOffset)}`);
}

async function addressFooterPadding(ft: Ft): Promise<void> {
  await navigateToDetail(ft);
  await clickMatching(ft, 'Add Address|新增地址');
  await ft.locator('[data-slot="dialog-content"] [data-slot="dialog-footer"]').waitFor('visible');
  const footerPadding = await ft.evaluate<{
    paddingTop: number;
    paddingBottom: number;
  }>(`(function(){
    var footer = document.querySelector('[data-slot="dialog-content"] [data-slot="dialog-footer"]') || document.querySelector('[data-slot="dialog-footer"]'); if (!footer) throw new Error('no footer');
    var style = getComputedStyle(footer); var px = function (v) { return parseFloat(v); };
    return { paddingTop: px(style.paddingTop), paddingBottom: px(style.paddingBottom) };
  })()`);
  if (footerPadding.paddingTop <= 0 || footerPadding.paddingBottom <= 0)
    throw new Error(`footer padding ${JSON.stringify(footerPadding)}`);
}

async function logisticsSelectStaysOpen(ft: Ft): Promise<void> {
  await navigateToDetail(ft);
  await clickMatching(ft, 'Add Logistics|新增物流');
  await ft.locator('[data-slot="drawer-content"]').waitFor('visible');
  // select trigger inside drawer; no chained locator. Scope scan in-page.
  const triggerClicked = await ft.evaluate<boolean>(`(function(){
    var drawer = document.querySelector('[data-slot="drawer-content"]'); if (!drawer) return false;
    var t = drawer.querySelector('[data-slot="select-trigger"]'); if (!t) return false; t.click(); return true;
  })()`);
  if (!triggerClicked) throw new Error('select trigger not found');
  await waitCond(
    ft,
    `(function(){ return !!document.querySelector('[data-slot="select-content"]'); })()`,
    10_000,
    'select content',
  );
  await sleep(ft, 500); // original waitForTimeout(500); verify still open after
  await ft.locator('[data-slot="select-content"]').waitFor('visible');
  const optionCount = await ft
    .locator('[data-slot="select-content"] [data-slot="select-item"]')
    .count();
  if (optionCount < 3) throw new Error(`optionCount ${optionCount} < 3`);
  // first select item; no chained `.first().click()`
  await ft.locator('[data-slot="select-content"] [data-slot="select-item"]').first().click();
  await waitCond(
    ft,
    `(function(){ var e=document.querySelector('[data-slot="select-content"]'); return !e || !(e.checkVisibility ? e.checkVisibility() : e.offsetParent !== null); })()`,
    2000,
    'select closed',
  );
}

async function logisticsDateEditable(ft: Ft): Promise<void> {
  await navigateToDetail(ft);
  await clickMatching(ft, 'Add Logistics|新增物流');
  await ft.locator('[data-slot="drawer-content"]').waitFor('visible');
  await ft.locator('[data-slot="drawer-content"] input[type="date"]').waitFor('visible');
  const editable = await ft.evaluate<boolean>(`(function(){
    var drawer = document.querySelector('[data-slot="drawer-content"]'); if (!drawer) return false;
    var input = drawer.querySelector('input[type="date"]'); if (!input) return false;
    return !input.disabled && !input.readOnly;
  })()`);
  if (!editable) throw new Error('date input not editable');
  await ft.locator('[data-slot="drawer-content"] input[type="date"]').fill('2025-12-31');
  const val = await ft.locator('[data-slot="drawer-content"] input[type="date"]').inputValue();
  if (val !== '2025-12-31') throw new Error(`date value ${val}`);
}

async function cancelReopen(ft: Ft): Promise<void> {
  await ft.addInitScript(NATIVE_DIALOG_INIT);
  await navigateToDetail(ft);
  await openDeleteLogisticsConfirm(ft);
  await clickInConfirm(ft, 'Cancel|取消');
  await waitCond(
    ft,
    `(function(){ return document.querySelectorAll('[role="alertdialog"][data-open]').length === 0; })()`,
    10_000,
    'closed1',
  );
  if (!(await logisticsCardContainsSfExpress(ft)))
    throw new Error('SF Express removed prematurely');
  // re-open
  const reopened = await ft.evaluate<boolean>(`(function(){
    var card = Array.from(document.querySelectorAll('[data-slot="card"]')).find(function (c) { return /Logistics|物流/i.test(c.textContent || '') && (c.textContent || '').includes('SF Express'); });
    if (!card) return false;
    var b = Array.from(card.querySelectorAll('button, [role="button"]')).find(function (x) { return /Delete|删除/i.test((x.textContent || '').trim()); });
    if (!b) return false; b.click(); return true;
  })()`);
  if (!reopened) throw new Error('reopen failed');
  await waitCond(
    ft,
    `(function(){ return document.querySelectorAll('[role="alertdialog"][data-open]').length > 0; })()`,
    10_000,
    'reopened',
  );
  await clickInConfirm(ft, 'Cancel|取消');
  await waitCond(
    ft,
    `(function(){ return document.querySelectorAll('[role="alertdialog"][data-open]').length === 0; })()`,
    10_000,
    'closed2',
  );
  await assertNoNativeDialogs(ft);
}

async function confirmRemoves(ft: Ft): Promise<void> {
  await ft.addInitScript(NATIVE_DIALOG_INIT);
  await navigateToDetail(ft);
  await openDeleteLogisticsConfirm(ft);
  await clickInConfirm(ft, 'Confirm|确认');
  await waitCond(
    ft,
    `(function(){ return document.querySelectorAll('[role="alertdialog"][data-open]').length === 0; })()`,
    10_000,
    'closed',
  );
  await waitCond(
    ft,
    `(function(){
      return !Array.from(document.querySelectorAll('[data-slot="card"]')).some(function (c) {
        return /Logistics|物流/i.test(c.textContent || '') && (c.textContent || '').includes('SF Express');
      });
    })()`,
    10_000,
    'SF Express removed',
  );
  if (await logisticsCardContainsSfExpress(ft)) throw new Error('SF Express still present');
  if ((await alertDialogCount(ft)) !== 0) throw new Error('leftover alert');
  // no `Confirm` heading `getByRole('heading',{name:/^Confirm$/})`
  const confirmHeading = await ft.evaluate<boolean>(`(function(){
    return Array.from(document.querySelectorAll('h1,h2,h3,h4,h5,h6,[role="heading"]')).some(function (h) { return (h.textContent || '').trim().toLowerCase() === 'confirm'; });
  })()`);
  if (confirmHeading) throw new Error('leftover Confirm heading');
  // back to list + unsaved-change confirm cancel
  await clickMatching(ft, 'Back to list|返回列表');
  await waitCond(
    ft,
    `(function(){ return document.querySelectorAll('[role="alertdialog"][data-open]').length > 0; })()`,
    10_000,
    'leave confirm',
  );
  const leaveConfirm = await ft.evaluate<boolean>(`(function(){
    var d = document.querySelector('[role="alertdialog"][data-open]'); if (!d) return false;
    return /leave|discard|未保存|离开/i.test(d.textContent || '');
  })()`);
  if (!leaveConfirm) throw new Error('no leave confirm content');
  await clickInConfirm(ft, 'Cancel|取消');
  await waitCond(
    ft,
    `(function(){ return document.querySelectorAll('[role="alertdialog"][data-open]').length === 0; })()`,
    10_000,
    'leave cancel',
  );
  await assertNoNativeDialogs(ft);
}

export default async function masterDetailDialogs(ft: Ft) {
  await ft.addInitScript(NATIVE_DIALOG_INIT);
  // one `ft`, sequential (original `test.describe` + serial-style independence)
  await addressBodyPadding(ft);
  await addressFooterPadding(ft);
  await logisticsSelectStaysOpen(ft);
  await logisticsDateEditable(ft);
  await cancelReopen(ft);
  await confirmRemoves(ft);
}
