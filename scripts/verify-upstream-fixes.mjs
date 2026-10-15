// 上游修复验证：1) form.target → aside 树过滤联动  2) dropdown item visible  3) 重置密码对话框行作用域
import { createRequire } from 'node:module';
const require = createRequire(import.meta.url);
const {
  chromium,
} = require('/Users/abc/app/nop-chaos-next-wt/nop-chaos-next-master/node_modules/.pnpm/playwright@1.63.0/node_modules/playwright');

const BASE = 'http://localhost:4173';
const OUT = 'test-results/_devshots';
const browser = await chromium.launch();
const page = await browser.newPage({ viewport: { width: 1440, height: 900 } });
const errors = [];
page.on('console', (m) => {
  if (m.type() === 'error') errors.push(m.text().slice(0, 200));
});
const ROW = '[data-slot="table-body"] tr[data-slot="table-row"]';

await page.goto(BASE + '/#/login');
await page.fill('input[name="username"]', 'nop');
await page.fill('input[name="password"]', '123');
await page.click('button[type="submit"]');
await page.waitForTimeout(1500);
await page.goto(BASE + '/#/flux-nop-auth-user');
await page.waitForSelector(ROW, { timeout: 20000 });
await page.evaluate(() => {
  window.__FLUX_DEBUG__ = true;
});

// ── 修复 1: aside 树选择 → form.target 提交 → crud 过滤 ──
await page.locator("[data-slot='tree-option-node']").filter({ hasText: '研发部' }).last().click();
await page.waitForTimeout(1500);
const afterTree = await page.evaluate(() => {
  const rowSel = '[data-slot="table-body"] tr[data-slot="table-row"]';
  const rows = document.querySelectorAll(rowSel).length;
  const depts = Array.from(document.querySelectorAll(`${rowSel} td:nth-child(4)`)).map(
    (td) => td.textContent,
  );
  const submit = (window.__fluxDebug ?? []).filter(
    (e) => e.phase === 'request' && e.url.includes('findPage'),
  ).length;
  return { rows, depts, submit };
});
console.log('FIX1_TREE_FILTER=' + JSON.stringify(afterTree));
await page.screenshot({ path: `${OUT}/fix1-aside-filter.png` });
// 复位：点回总公司(无 deptId 过滤) → 全部
await page.locator("[data-slot='tree-option-node']").filter({ hasText: '总公司' }).last().click();
await page.waitForTimeout(1200);

// ── 修复 2: 更多下拉 visible(第一行 alice 启用 → 应只有 禁用用户,无 启用用户) ──
await page.locator(ROW).first().getByRole('button', { name: '更多' }).click();
await page.waitForTimeout(500);
const dropdownState = await page.evaluate(() => {
  const items = Array.from(document.querySelectorAll('[data-slot="dropdown-menu-item"]')).map(
    (el) => el.textContent?.trim(),
  );
  return items;
});
console.log('FIX2_DROPDOWN_ITEMS=' + JSON.stringify(dropdownState));
await page.screenshot({ path: `${OUT}/fix2-dropdown.png` });
await page.keyboard.press('Escape');
await page.waitForTimeout(300);

// ── 修复 3: 重置密码对话框用户名回显 ──
await page.locator(ROW).first().getByRole('button', { name: '更多' }).click();
await page.waitForTimeout(400);
await page.getByText('重置密码', { exact: true }).click();
await page.waitForTimeout(800);
const resetState = await page.evaluate(() => {
  const dialog = document.querySelector('[data-slot="dialog-surface"]');
  const bodyText = dialog?.textContent ?? '';
  return { showsUser: bodyText.includes('alice'), bodySnippet: bodyText.slice(0, 160) };
});
console.log('FIX3_RESET_DIALOG=' + JSON.stringify(resetState));
await page.screenshot({ path: `${OUT}/fix3-reset-dialog.png` });
await page.keyboard.press('Escape');

console.log('CONSOLE_ERRORS=' + JSON.stringify(errors.slice(0, 5)));
await browser.close();
console.log('done');
