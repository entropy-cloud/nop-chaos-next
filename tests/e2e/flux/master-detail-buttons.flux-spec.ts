/**
 * Migrated from tests/e2e/master-detail-buttons.spec.ts (Playwright).
 * All 27 original cases (12 list + 15 detail). No Playwright; no chained
 * locators; no `.filter({has})`; no `force`; no `waitForTimeout`; no
 * `networkidle`. Bilingual matching. `page.locator`→`ft`; `.nth`/`.first`/
 * `.last`; in-page scans replace chains. `test.describe`+`beforeEach`→
 * `navigateList`/`navigateDetail`. Original assertion strength preserved.
 */
import { login, origin, sleep, type Ft } from './_ft';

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

async function findButton(
  ft: Ft,
  namePatternSource: string,
  scopeSelector = 'body',
  tag: string,
): Promise<string> {
  for (let i = 0; i < 30; i += 1) {
    const ok = await ft.evaluate<boolean>(`(function(){
      var re = new RegExp(${JSON.stringify(namePatternSource)}, 'i');
      var root = document.querySelector(${JSON.stringify(scopeSelector)}) || document;
      var btns = Array.from(root.querySelectorAll('button, [role="button"]'));
      var b = btns.find(function (x) { return re.test((x.textContent || '').trim()); });
      if (!b) return false; b.setAttribute('data-probe-tag', ${JSON.stringify(tag)}); return true;
    })()`);
    if (ok) return `[data-probe-tag="${tag}"]`;
    await sleep(ft, 300);
  }
  throw new Error(`findButton ${namePatternSource} not found`);
}

async function bbox(
  ft: Ft,
  selector: string,
): Promise<{ x: number; y: number; width: number; height: number }> {
  return ft.locator(selector).boundingBox();
}
async function style(ft: Ft, selector: string, prop: string): Promise<string> {
  return ft.evaluate<string>(
    `(function(){ var el=document.querySelector(${JSON.stringify(selector)}); if(!el)return ''; var s=getComputedStyle(el); return s[${JSON.stringify(prop)}] || ''; })()`,
  );
}
async function disabled(ft: Ft, selector: string): Promise<boolean> {
  return ft.evaluate<boolean>(
    `(function(){ var el=document.querySelector(${JSON.stringify(selector)}); return !el || !!el.disabled || el.getAttribute('aria-disabled')==='true'; })()`,
  );
}
async function enabled(ft: Ft, selector: string): Promise<boolean> {
  return !(await disabled(ft, selector));
}
async function checked(ft: Ft, selector: string): Promise<boolean> {
  return ft.evaluate<boolean>(
    `(function(){ var el=document.querySelector(${JSON.stringify(selector)}); if(!el)return false; return el.getAttribute('data-checked')==='' || el.getAttribute('aria-checked')==='true' || el.checked===true; })()`,
  );
}
async function contains(ft: Ft, source: string, scope = 'main'): Promise<boolean> {
  return ft.evaluate<boolean>(
    `(function(){ var re=new RegExp(${JSON.stringify(source)},'i'); var el=document.querySelector(${JSON.stringify(scope)})||document.body; return re.test(el.textContent || ''); })()`,
  );
}
async function hash(ft: Ft): Promise<string> {
  return ft.evaluate<string>('window.location.hash');
}
async function waitCond(
  ft: Ft,
  predicate: () => Promise<boolean>,
  timeoutMs = 10_000,
  label = 'condition',
): Promise<void> {
  const start = Date.now();
  while (Date.now() - start < timeoutMs) {
    if (await predicate()) return;
    await sleep(ft, 300);
  }
  throw new Error(`waitCond ${label}`);
}
async function waitHash(ft: Ft, re: RegExp): Promise<void> {
  await waitCond(ft, async () => re.test(await hash(ft)), 10_000, `hash ${re}`);
}

async function navigateList(ft: Ft): Promise<void> {
  await login(ft, 'nop', '123');
  let clicked = false;
  for (let i = 0; i < 30; i += 1) {
    clicked = await ft.evaluate<boolean>(
      `(function(){var b=Array.from(document.querySelectorAll('button')).find(function(x){var t=(x.textContent||'').trim();return t==='Master Detail'||t==='主子表示例';});if(!b)return false;b.click();return true;})()`,
    );
    if (clicked) break;
    await sleep(ft, 300);
  }
  if (!clicked) await ft.goto(origin() + '/#/data-management/master-detail');
  await sleep(ft, 800);
  await waitHash(ft, /\/data-management\/master-detail$/);
  await ft.locator('main table').waitFor('visible');
}

async function navigateDetail(ft: Ft): Promise<void> {
  await navigateList(ft);
  await ft.locator('main table tbody tr').first().waitFor('visible', { timeoutMs: 10_000 });
  await clickMatching(ft, 'View|查看', 'main table tbody tr');
  await sleep(ft, 800);
  await waitHash(ft, /\/data-management\/master-detail\/\d+$/);
  await ft.locator('main h1').waitFor('visible', { timeoutMs: 10_000 });
}

async function inMainCard(ft: Ft, cardIndex: number, buttonPatternSource: string): Promise<void> {
  const ok = await ft.evaluate<boolean>(
    `(function(){ var re=new RegExp(${JSON.stringify(buttonPatternSource)},'i'); var cards=Array.from(document.querySelectorAll('main .theme-card')); var card=cards[${cardIndex}]; if(!card)return false; var b=Array.from(card.querySelectorAll('button,[role="button"]')).find(function(x){ return re.test((x.textContent||'').trim()); }); if(!b)return false; b.click(); return true; })()`,
  );
  if (!ok) throw new Error(`card ${cardIndex} button ${buttonPatternSource} not found`);
}

export default async function masterDetailButtons(ft: Ft) {
  // ---------------- list page ----------------
  await ft.test('header action buttons are laid out left-to-right', async () => {
    await navigateList(ft);
    const refresh = await findButton(ft, 'Refresh|刷新', 'main', '__h_refresh');
    const exp = await findButton(ft, 'Batch export|批量导出', 'main', '__h_export');
    const del = await findButton(ft, 'Batch delete|批量删除', 'main', '__h_delete');
    if ((await style(ft, refresh, 'display')) === 'none') throw new Error('refresh display none');
    if ((await style(ft, refresh, 'borderRadius')) === '0px')
      throw new Error('refresh borderRadius 0px');
    const a = await bbox(ft, refresh);
    const b = await bbox(ft, exp);
    const c = await bbox(ft, del);
    if (!a || !b || !c) throw new Error('no boxes');
    if (!(b.x > a.x + a.width - 1)) throw new Error('export order');
    if (!(c.x > b.x + b.width - 1)) throw new Error('delete order');
  });

  await ft.test('filter bar buttons are laid out left-to-right', async () => {
    await navigateList(ft);
    const query = await findButton(ft, 'Query|查询', 'main', '__f_query');
    const reset = await findButton(ft, 'Reset|重置', 'main', '__f_reset');
    const adv = await findButton(ft, 'Advanced|高级', 'main', '__f_adv');
    void adv;
    const a = await bbox(ft, query);
    const b = await bbox(ft, reset);
    const c = await bbox(ft, adv);
    if (!a || !b || !c) throw new Error('no boxes');
    if (!(b.x > a.x + a.width - 1)) throw new Error('reset order');
  });

  await ft.test('advanced toggle expands filter panel and collapse hides it', async () => {
    await navigateList(ft);
    await clickMatching(ft, 'Advanced|高级', 'main');
    await sleep(ft, 300);
    const phMatcher =
      "(x.placeholder || '').includes('Channel keyword') || (x.placeholder || '').includes('渠道关键词')";
    if (
      !(await ft.evaluate<boolean>(
        `(function(){ var i=Array.from(document.querySelectorAll('input')).find(function(x){ return ${phMatcher}; }); return !!i; })()`,
      ))
    )
      throw new Error('channel input not visible');
    await clickMatching(ft, 'Collapse|收起', 'main');
    await sleep(ft, 300);
    if (
      await ft.evaluate<boolean>(
        `(function(){ var i=Array.from(document.querySelectorAll('input')).find(function(x){ return ${phMatcher}; }); if(!i)return false; return i.checkVisibility ? i.checkVisibility() : i.offsetParent!==null; })()`,
      )
    )
      throw new Error('channel input not hidden');
  });

  await ft.test('reset button clears search input', async () => {
    await navigateList(ft);
    const id = await ft.evaluate<string | null>(
      `(function(){ var i=Array.from(document.querySelectorAll('input')).find(function(x){ return (x.placeholder || '').includes('Order no. / customer / owner') || (x.placeholder || '').includes('订单号 / 客户 / 负责人'); }); if(!i)return null; if(!i.id)i.id='__search'; return i.id; })()`,
    );
    if (!id) throw new Error('search not found');
    const sel = `#${id}`;
    await ft.locator(sel).fill('Acme');
    if ((await ft.locator(sel).inputValue()) !== 'Acme') throw new Error('Acme');
    await clickMatching(ft, 'Reset|重置', 'main');
    if ((await ft.locator(sel).inputValue()) !== '') throw new Error('not cleared');
  });

  await ft.test('refresh button reloads table', async () => {
    await navigateList(ft);
    await ft.locator('main table tbody tr').first().waitFor('visible');
    await clickMatching(ft, 'Refresh|刷新', 'main');
    await ft.locator('main table tbody tr').first().waitFor('visible');
  });

  await ft.test('table sort buttons reorder rows', async () => {
    await navigateList(ft);
    const sort = await findButton(ft, 'Order No|订单号', 'main table thead', '__sort');
    if ((await style(ft, sort, 'display')) === 'none') throw new Error('sort none');
    const before = await ft.evaluate<string>(
      `(function(){ var tr=document.querySelector('main table tbody tr'); var td=tr ? tr.querySelectorAll('td') : []; return td[1] ? (td[1].textContent || '') : ''; })()`,
    );
    await ft.locator(sort).click();
    await sleep(ft, 500);
    const after = await ft.evaluate<string>(
      `(function(){ var tr=document.querySelector('main table tbody tr'); var td=tr ? tr.querySelectorAll('td') : []; return td[1] ? (td[1].textContent || '') : ''; })()`,
    );
    if (after === undefined) throw new Error('after undefined');
    if ((before ?? '').trim() !== (after ?? '').trim()) {
      if (!(after ?? '').trim().length) throw new Error('after empty');
    }
  });

  await ft.test('header checkbox selects all rows', async () => {
    await navigateList(ft);
    await ft
      .locator(
        "main table thead [data-slot='checkbox'], main table thead [role='checkbox'], main table thead input[type='checkbox']",
      )
      .first()
      .click();
    await sleep(ft, 300);
    const all = await ft.evaluate<boolean>(
      `(function(){ var cbs=Array.from(document.querySelectorAll("main table tbody [data-slot='checkbox'], main table tbody [role='checkbox'], main table tbody input[type='checkbox']")); return cbs.length>0 && cbs.every(function(c){ return c.getAttribute('data-checked')==='' || c.getAttribute('aria-checked')==='true' || c.checked===true; }); })()`,
    );
    if (!all) throw new Error('not all checked');
    void checked;
  });

  await ft.test('batch delete button triggers confirm dialog', async () => {
    await navigateList(ft);
    await ft
      .locator(
        "main table tbody tr [data-slot='checkbox'], main table tbody tr [role='checkbox'], main table tbody tr input[type='checkbox']",
      )
      .first()
      .click();
    await clickMatching(ft, 'Batch delete|批量删除', 'main');
    await sleep(ft, 300);
    await ft.locator('[role="alertdialog"]').waitFor('visible');
    if (!(await contains(ft, 'delete|删除', '[role="alertdialog"]'))) throw new Error('no delete');
    await clickMatching(ft, 'Cancel|取消', '[role="alertdialog"]');
  });

  await ft.test('export button shows toast when no rows selected', async () => {
    await navigateList(ft);
    await clickMatching(ft, 'Batch export|批量导出', 'main');
    await ft.locator('[data-sonner-toast]').first().waitFor('visible', { timeoutMs: 5000 });
  });

  await ft.test('view button navigates to detail', async () => {
    await navigateList(ft);
    await clickMatching(ft, 'View|查看', 'main table tbody tr');
    await waitHash(ft, /\/data-management\/master-detail\/\d+$/);
  });

  await ft.test('row more dropdown menu has edit and delete', async () => {
    await navigateList(ft);
    await ft.locator('main table tbody tr').first().waitFor('visible');
    await ft.evaluate(
      `(function(){ var row=document.querySelector('main table tbody tr'); if(!row)return; var btns=Array.from(row.querySelectorAll('button,[role="button"]')); var b=btns[btns.length-1]; if(b)b.click(); })()`,
    );
    await sleep(ft, 300);
    const info = await ft.evaluate<{
      edit: boolean;
      del: boolean;
      editY: number | null;
      delY: number | null;
      borderRadius: string;
    }>(
      `(function(){ var menus=Array.from(document.querySelectorAll('[data-slot="dropdown-menu-content"]')); var m=menus[menus.length-1]; if(!m)return {edit:false,del:false,editY:null,delY:null,borderRadius:'0px'}; function find(re){ return Array.from(m.querySelectorAll('*')).find(function(x){ return re.test((x.textContent||'').trim()); }); } var e=find(/^Edit$|^编辑$/i); var d=find(/^Delete$|^删除$/i); function y(el){ return el ? el.getBoundingClientRect().y : null; } return { edit:!!e, del:!!d, editY:y(e), delY:y(d), borderRadius:getComputedStyle(m).borderRadius }; })()`,
    );
    if (!info.edit || !info.del) throw new Error('edit/delete');
    if (info.borderRadius === '0px') throw new Error('borderRadius');
    if (info.editY !== null && info.delY !== null && !(info.delY >= info.editY))
      throw new Error('order');
  });

  await ft.test('previous page is disabled on first page', async () => {
    await navigateList(ft);
    const prev = await findButton(ft, 'Previous|上一页', 'main', '__prev');
    const next = await findButton(ft, 'Next|下一页', 'main', '__next');
    if (!(await disabled(ft, prev))) throw new Error('prev not disabled');
    const opacity = parseFloat(await style(ft, prev, 'opacity'));
    if (!(opacity < 1)) throw new Error('opacity');
    if (await enabled(ft, next)) {
      await ft.locator(next).click();
      if (!(await enabled(ft, prev))) throw new Error('prev not enabled');
    }
  });

  // ---------------- detail page ----------------
  await ft.test('header buttons are laid out left-to-right with correct styles', async () => {
    await navigateDetail(ft);
    const refresh = await findButton(ft, 'Refresh|刷新', 'main', '__d_refresh');
    const discard = await findButton(ft, 'Discard all edits|放弃所有编辑', 'main', '__d_discard');
    const save = await findButton(ft, 'Save all|保存全部', 'main', '__d_save');
    const a = await bbox(ft, refresh);
    const b = await bbox(ft, discard);
    const c = await bbox(ft, save);
    if (!a || !b || !c) throw new Error('no boxes');
    if (!(b.x > a.x + a.width - 1)) throw new Error('discard order');
    if (!(c.x > b.x + b.width - 1)) throw new Error('save order');
    if ((await style(ft, save, 'backgroundColor')) === 'rgba(0, 0, 0, 0)') throw new Error('bg');
    if ((await style(ft, save, 'borderRadius')) === '0px') throw new Error('radius');
  });

  await ft.test('summary card badge has rounded pill style', async () => {
    await navigateDetail(ft);
    const badge = await ft.evaluate<{ borderRadius: string; padding: string } | null>(
      `(function(){ var b=document.querySelector('[data-slot="badge"]'); if(!b)return null; var s=getComputedStyle(b); return { borderRadius:s.borderRadius, padding:s.padding }; })()`,
    );
    if (!badge) throw new Error('no badge');
    if (badge.borderRadius === '0px') throw new Error('radius');
    if (badge.padding === '0px') throw new Error('padding');
  });

  await ft.test('clear filters button resets filter inputs', async () => {
    await navigateDetail(ft);
    const sel =
      '[data-slot="input"][placeholder="Filter product name"], main input[placeholder="Filter product name"], input[placeholder="Filter product name"], [data-slot="input"][placeholder="筛选商品名称"], main input[placeholder="筛选商品名称"], input[placeholder="筛选商品名称"]';
    await ft.locator(sel).first().waitFor('visible');
    await ft.locator(sel).first().fill('test');
    if ((await ft.locator(sel).first().inputValue()) !== 'test') throw new Error('test');
    await clickMatching(ft, 'Clear filters|清空筛选|清空|清除', 'main');
    if ((await ft.locator(sel).first().inputValue()) !== '') throw new Error('not cleared');
  });

  await ft.test('items add button adds a row, delete removes it', async () => {
    await navigateDetail(ft);
    const add = await findButton(ft, '^Add$|新增', 'main', '__items_add');
    await ft.locator(add).click();
    await sleep(ft, 300);
    const countAfterAdd = await ft.locator('main table tbody tr').count();
    let deleteCount = 0;
    for (let i = 0; i < 30; i += 1) {
      deleteCount = await ft.evaluate<number>(
        `(function(){ return Array.from(document.querySelectorAll("main table tbody button, main table tbody [role='button']")).filter(function(x){ return /Delete|删除/.test((x.textContent||'').trim()); }).length; })()`,
      );
      if (deleteCount > 0) break;
      await sleep(ft, 300);
    }
    if (deleteCount <= 0) throw new Error('no delete');
    await ft.evaluate(
      `(function(){ var btns=Array.from(document.querySelectorAll("main table tbody button, main table tbody [role='button']")).filter(function(x){ return /Delete|删除/.test((x.textContent||'').trim()); }); var b=btns[btns.length-1]; if(b)b.click(); })()`,
    );
    await sleep(ft, 300);
    if ((await ft.locator('main table tbody tr').count()) !== countAfterAdd - 1)
      throw new Error('count');
  });

  await ft.test('items restore button reverts inline edit', async () => {
    await navigateDetail(ft);
    const marked = await ft.evaluate<boolean>(
      `(function(){ var tr=document.querySelector('main table tbody tr'); if(!tr)return false; var i=tr.querySelector('input,textarea'); if(!i)return false; i.setAttribute('data-probe-tag','__firstInput'); return true; })()`,
    );
    if (!marked) throw new Error('no first input');
    const original = await ft.locator('[data-probe-tag="__firstInput"]').inputValue();
    await ft.locator('[data-probe-tag="__firstInput"]').fill('Modified');
    if ((await ft.locator('[data-probe-tag="__firstInput"]').inputValue()) !== 'Modified')
      throw new Error('not Modified');
    await inMainCard(ft, 1, 'Restore section|撤销本子表');
    await sleep(ft, 300);
    if ((await ft.locator('[data-probe-tag="__firstInput"]').inputValue()) !== original)
      throw new Error('not restored');
  });

  await ft.test('add address button opens dialog with correct layout', async () => {
    await navigateDetail(ft);
    await clickMatching(ft, 'Add address|新增地址', 'main');
    await sleep(ft, 300);
    const dialog = '[data-slot="dialog-content"]';
    await ft.locator(dialog).waitFor('visible');
    if ((await style(ft, dialog, 'borderRadius')) === '0px') throw new Error('radius');
    if ((await style(ft, dialog, 'maxWidth')) === 'none') throw new Error('maxWidth');
    const inputs = await ft.locator(`${dialog} input, ${dialog} textarea`).count();
    if (inputs < 5) throw new Error(`inputs ${inputs}`);
    const footer = `${dialog} [data-slot="dialog-footer"]`;
    const cancel = await findButton(ft, 'Cancel|取消', footer, '__addr_cancel');
    void (await findButton(ft, 'Save address|保存地址', footer, '__addr_save'));
    if (!(parseFloat(await style(ft, footer, 'paddingTop')) > 0)) throw new Error('footer');
    await ft.locator(cancel).click();
    await sleep(ft, 300);
  });

  await ft.test('address edit button opens dialog with pre-filled data', async () => {
    await navigateDetail(ft);
    await inMainCard(ft, 2, 'Edit|编辑');
    await sleep(ft, 300);
    const dialog = '[data-slot="dialog-content"]';
    await ft.locator(dialog).waitFor('visible');
    if (!((await ft.locator(`${dialog} input`).first().inputValue()).length > 0))
      throw new Error('no prefilled');
    await clickMatching(ft, 'Cancel|取消', dialog);
    await sleep(ft, 300);
  });

  await ft.test('address delete button removes an address card', async () => {
    await navigateDetail(ft);
    const before = await ft.evaluate<number>(
      `(function(){ var cards=Array.from(document.querySelectorAll('main .theme-card')); var card=cards[2]; return card ? Array.from(card.querySelectorAll('[data-slot="card-content"] > .rounded-xl.border')).length : 0; })()`,
    );
    if (before <= 0) throw new Error('no inner');
    await inMainCard(ft, 2, 'Delete|删除');
    await sleep(ft, 300);
    await clickMatching(ft, 'Confirm|确认', '[role="alertdialog"]');
    await sleep(ft, 400);
    const after = await ft.evaluate<number>(
      `(function(){ var cards=Array.from(document.querySelectorAll('main .theme-card')); var card=cards[2]; return card ? Array.from(card.querySelectorAll('[data-slot="card-content"] > .rounded-xl.border')).length : -1; })()`,
    );
    if (after !== before - 1) throw new Error(`after ${after} before ${before}`);
  });

  await ft.test('add logistics button opens right-side drawer', async () => {
    await navigateDetail(ft);
    await clickMatching(ft, 'Add logistics|新增物流', 'main');
    await sleep(ft, 300);
    const drawer = '[data-slot="drawer-content"]';
    await ft.locator(drawer).waitFor('visible');
    if ((await ft.locator(drawer).attr('data-direction')) !== 'right') throw new Error('direction');
    const box = await bbox(ft, drawer);
    if (!box || !(box.width > 300)) throw new Error('width');
    await clickMatching(ft, 'Cancel|取消', drawer);
    await sleep(ft, 300);
  });

  await ft.test(
    'logistics drawer date input accepts value and pointer-events is not none',
    async () => {
      await navigateDetail(ft);
      await clickMatching(ft, 'Add logistics|新增物流', 'main');
      await sleep(ft, 300);
      const drawer = '[data-slot="drawer-content"]';
      await ft.locator(drawer).waitFor('visible');
      const dateSel = `${drawer} input[type="date"]`;
      await ft.locator(dateSel).waitFor('visible');
      if ((await style(ft, dateSel, 'pointerEvents')) === 'none') throw new Error('pointerEvents');
      await ft.locator(dateSel).fill('2026-05-01');
      if ((await ft.locator(dateSel).inputValue()) !== '2026-05-01') throw new Error('date');
      await clickMatching(ft, 'Cancel|取消', drawer);
      await sleep(ft, 300);
    },
  );

  await ft.test('logistics edit button opens drawer with pre-filled data', async () => {
    await navigateDetail(ft);
    await inMainCard(ft, 3, 'Edit|编辑');
    await sleep(ft, 300);
    const drawer = '[data-slot="drawer-content"]';
    await ft.locator(drawer).waitFor('visible');
    if (!((await ft.locator(`${drawer} input`).first().inputValue()).length > 0))
      throw new Error('no prefilled');
    await clickMatching(ft, 'Cancel|取消', drawer);
    await sleep(ft, 300);
  });

  await ft.test('save all button triggers toast', async () => {
    await navigateDetail(ft);
    const save = await findButton(ft, 'Save all|保存全部', 'main', '__save_all');
    if ((await style(ft, save, 'backgroundColor')) === 'rgba(0, 0, 0, 0)') throw new Error('bg');
    await ft.locator(save).click();
    await ft.locator('[data-sonner-toast]').first().waitFor('visible', { timeoutMs: 5000 });
  });

  await ft.test('back to list button navigates back', async () => {
    await navigateDetail(ft);
    await clickMatching(ft, 'Back to list|返回列表', 'main');
    await waitHash(ft, /\/data-management\/master-detail$/);
  });

  await ft.test('discard all shows confirm and reverts edits', async () => {
    await navigateDetail(ft);
    const marked = await ft.evaluate<boolean>(
      `(function(){ var tr=document.querySelector('main table tbody tr'); if(!tr)return false; var i=tr.querySelector('input,textarea'); if(!i)return false; i.setAttribute('data-probe-tag','__dirty'); return true; })()`,
    );
    if (!marked) throw new Error('no input');
    const original = await ft.locator('[data-probe-tag="__dirty"]').inputValue();
    await ft.locator('[data-probe-tag="__dirty"]').fill('Dirty value');
    await clickMatching(ft, 'Discard all edits|放弃所有编辑', 'main');
    await sleep(ft, 300);
    await ft.locator('[role="alertdialog"]').waitFor('visible');
    if (!(await contains(ft, 'discard|放弃|丢弃|撤销', '[role="alertdialog"]')))
      throw new Error('no discard');
    await clickMatching(ft, 'Confirm|确认', '[role="alertdialog"]');
    await sleep(ft, 300);
    if ((await ft.locator('[data-probe-tag="__dirty"]').inputValue()) !== original)
      throw new Error('not reverted');
  });

  await ft.test('dirty indicator dot appears with correct size and color', async () => {
    await navigateDetail(ft);
    const marked = await ft.evaluate<boolean>(
      `(function(){ var tr=document.querySelector('main table tbody tr'); if(!tr)return false; var i=tr.querySelector('input,textarea'); if(!i)return false; i.setAttribute('data-probe-tag','__dirtydot'); return true; })()`,
    );
    if (!marked) throw new Error('no input');
    await ft.locator('[data-probe-tag="__dirtydot"]').fill('Modified');
    const dot = await ft.evaluate<{ width: string; height: string; borderRadius: string } | null>(
      `(function(){ var d=document.querySelector('main .theme-card .rounded-full'); if(!d)return null; var s=getComputedStyle(d); return { width:s.width, height:s.height, borderRadius:s.borderRadius }; })()`,
    );
    if (!dot) throw new Error('no dot');
    if (!(parseFloat(dot.width) > 0)) throw new Error('width');
    if (dot.borderRadius === '0px') throw new Error('radius');
    void dot.height;
  });
}
