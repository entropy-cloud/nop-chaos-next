// dev:mock 交互走查脚本：对 flux-nop-auth-user 页面的每个可操作控件截图。
// 用法：node scripts/dev-mock-walkthrough.mjs（需 dev:mock 已在 4173 运行）
import { createRequire } from 'node:module';
const require = createRequire(import.meta.url);
const {
  chromium,
} = require('/Users/abc/app/nop-chaos-next-wt/nop-chaos-next-master/node_modules/.pnpm/playwright@1.63.0/node_modules/playwright');
import { mkdirSync } from 'node:fs';

const BASE = process.env.DEV_BASE_URL ?? 'http://localhost:4173';
const OUT = 'test-results/_devshots';
mkdirSync(OUT, { recursive: true });

const browser = await chromium.launch();
const page = await browser.newPage({ viewport: { width: 1440, height: 900 } });
page.setDefaultTimeout(15000);

const shot = (name) => page.screenshot({ path: `${OUT}/${name}.png`, fullPage: true });
const ROW = '[data-slot="table-body"] tr[data-slot="table-row"]';

// 登录
await page.goto(BASE + '/#/login');
await page.waitForSelector('input[name="username"]');
await page.fill('input[name="username"]', 'nop');
await page.fill('input[name="password"]', '123');
await page.click('button[type="submit"]');
await page.waitForTimeout(1500);

// 打开页面
await page.evaluate(() => {
  window.__FLUX_DEBUG__ = true;
});
await page.goto(BASE + '/#/flux-nop-auth-user');
try {
  await page.waitForSelector(ROW, { timeout: 12000 });
} catch (e) {
  const dbg = await page.evaluate(() => (window.__fluxDebug ?? []).slice(-20));
  await page.screenshot({ path: `${OUT}/00-stuck.png`, fullPage: true });
  console.log('FLUX_DEBUG=' + JSON.stringify(dbg, null, 1).slice(0, 3000));
  throw e;
}
await page.waitForTimeout(800);
await shot('01-grid-1440');

// 1920 / 1024 宽度
await page.setViewportSize({ width: 1920, height: 1000 });
await page.waitForTimeout(400);
await shot('02-grid-1920');
await page.setViewportSize({ width: 1024, height: 800 });
await page.waitForTimeout(400);
await shot('03-grid-1024');
await page.setViewportSize({ width: 1440, height: 900 });
await page.waitForTimeout(400);

// 搜索/重置
await page.getByLabel('用户名').fill('ali');
await page.getByRole('button', { name: '搜索' }).click();
await page.waitForTimeout(600);
await shot('04-search-filtered');
await page.getByRole('button', { name: '重置' }).click();
await page.waitForTimeout(600);

// 字典下拉（性别）
await page.getByRole('combobox', { name: '性别' }).first().click();
await page.waitForTimeout(400);
await shot('05-dict-open');
await page.keyboard.press('Escape');

// aside 树点击（研发部）
{
  const probe = await page.evaluate(() => {
    const aside = document.querySelector("[data-slot='page-aside']");
    const nodes = Array.from(aside?.querySelectorAll('*') ?? []).filter(
      (el) => el.textContent === '研发部' && el.children.length === 0,
    );
    const target = nodes[nodes.length - 1];
    const rect = target.getBoundingClientRect();
    const cx = rect.x + rect.width / 2,
      cy = rect.y + rect.height / 2;
    const top = document.elementFromPoint(cx, cy);
    const chain = [];
    let el = target;
    while (el && el !== document.body && chain.length < 8) {
      const cs = getComputedStyle(el);
      chain.push({
        tag: el.tagName,
        slot: el.getAttribute('data-slot'),
        cls: String(el.className).slice(0, 60),
        pe: cs.pointerEvents,
        pos: cs.position,
        z: cs.zIndex,
      });
      el = el.parentElement;
    }
    return {
      targetCls: String(target.className),
      topIsTarget: top === target,
      topCls: top ? String(top.className).slice(0, 80) : null,
      topSlot: top?.getAttribute?.('data-slot'),
      chain,
    };
  });
  console.log('ASIDE_PROBE=' + JSON.stringify(probe, null, 1));
}

// 列排序
await page.locator('thead').getByRole('button', { name: '用户名' }).click();
await page.waitForTimeout(600);
await shot('07-sort');
await page.locator('thead').getByRole('button', { name: '用户名' }).click();
await page.waitForTimeout(400);

// 行选择 + 批量删除确认
await page.locator(ROW).first().locator('[data-slot="checkbox"]').click();
await page.waitForTimeout(300);
await page.getByRole('button', { name: '批量删除' }).click();
await page.waitForTimeout(500);
await shot('08-batch-delete-confirm');
await page.keyboard.press('Escape');
await page.waitForTimeout(300);
await page.locator(ROW).first().locator('[data-slot="checkbox"]').click();

// 查看
await page.locator(ROW).first().getByRole('button', { name: '查看' }).click();
await page.waitForTimeout(700);
await shot('09-view-dialog');
await page.keyboard.press('Escape');
await page.waitForTimeout(400);

// 更多下拉
async function openMore() {
  await page.locator(ROW).first().getByRole('button', { name: '更多' }).click();
  await page.waitForTimeout(400);
}
await openMore();
await shot('10-more-dropdown');

// 编辑对话框（下拉内菜单项）
await page.getByText('编辑', { exact: true }).click();
await page.waitForTimeout(800);
await shot('11-edit-dialog');
await page.keyboard.press('Escape');
await page.waitForTimeout(400);

// 重置密码
await openMore();
await page.getByText('重置密码', { exact: true }).click();
await page.waitForTimeout(500);
await shot('12-reset-password');
await page.keyboard.press('Escape');
await page.waitForTimeout(400);

// 禁用用户确认（第一行是启用态）
await openMore();
await page.getByText('禁用用户', { exact: true }).click();
await page.waitForTimeout(500);
await shot('13-disable-confirm');
await page.keyboard.press('Escape');
await page.waitForTimeout(400);

// 新增对话框 tab1
await page.getByRole('button', { name: '新增' }).click();
await page.waitForTimeout(700);
await shot('14-add-tab1');
// tree-select 打开
await page
  .getByRole('button', { name: '所属部门' })
  .click()
  .catch(() => {});
await page.waitForTimeout(400);
await shot('15-add-treeselect');
await page.keyboard.press('Escape');
// tab2 + 职务 picker
await page.locator('[data-slot="dialog-surface"]').getByText('扩展信息').click();
await page.waitForTimeout(400);
await shot('16-add-tab2');
await page
  .getByRole('button', { name: '职务' })
  .click()
  .catch(() => {});
await page.waitForTimeout(500);
await shot('17-add-position-picker');
await page.keyboard.press('Escape');
await page.waitForTimeout(300);
// 分页：每页行数
await page.keyboard.press('Escape');
await page.waitForTimeout(400);
await page
  .locator('[data-slot="table-pagination"]')
  .getByRole('combobox')
  .click()
  .catch(() => {});
await page.waitForTimeout(400);
await shot('18-page-size');
await page.keyboard.press('Escape');

await browser.close();
console.log('walkthrough done');
