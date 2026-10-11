import { expect } from '@playwright/test';
import type { Page } from '@playwright/test';
import { mockLogin, test, getEngineType } from '@nop-chaos/e2e-shared';

// 被测页面是 nop-entropy 真实页面（PageProvider flux schema 落盘为 /data/flux-nop-auth-user.json，
// mock 菜单 flux-nop-auth-user 挂载）。e2e 构建为 --mode mock（playwright 默认 APP_MODE=mock），
// 数据面由 apps/main/src/flux/mockData.ts 的应用级 mock 层供数（findPage/get/save/delete/dict/tree），
// 断言全部走行为语义（渲染结果/过滤/联动），不拦截网络。

const MENU_TITLE = 'Flux 实页:用户管理';
const ROW_SELECTOR = '[data-slot="table-body"] tr[data-slot="table-row"]';

async function openRealUserPage(page: Page) {
  await expect(page.getByRole('button', { name: MENU_TITLE })).toBeVisible({ timeout: 15_000 });
  await page.getByRole('button', { name: MENU_TITLE }).click();
  await expect(page.locator(ROW_SELECTOR).first()).toBeVisible({ timeout: 15_000 });
}

test.describe('flux real nop-entropy page: NopAuthUser main', () => {
  test.beforeEach(async ({ page }) => {
    test.skip(getEngineType() !== 'flux', 'Flux-only test');
    await mockLogin(page, { mockMenuRoutes: false });
    await openRealUserPage(page);
  });

  test('renders the real PageProvider schema as a standard crud grid', async ({ page }) => {
    await expect(page.getByRole('button', { name: '新增' })).toBeVisible();
    await expect(page.getByRole('button', { name: '批量删除' })).toBeVisible();

    for (const header of ['用户名', '昵称', '所属部门', '性别', '电话', '用户类型', '用户状态']) {
      await expect(page.getByText(header).first()).toBeVisible();
    }

    const firstRow = page.locator(ROW_SELECTOR).first();
    await expect(firstRow).toContainText('alice');
    await expect(firstRow).toContainText('研发部');
    await expect(firstRow).toContainText('男');
    await expect(firstRow.getByRole('button', { name: '查看' })).toBeVisible();
    await expect(firstRow.getByRole('button', { name: '更多' })).toBeVisible();
    await expect(page.getByText('共 5 条')).toBeVisible();
  });

  test('query filter narrows the grid via the mock data layer', async ({ page }) => {
    await page.getByLabel('用户名').fill('ali');
    await page.getByRole('button', { name: '搜索' }).click();

    await expect(page.locator(ROW_SELECTOR)).toHaveCount(1);
    await expect(page.locator(ROW_SELECTOR).first()).toContainText('alice');
    await expect(page.getByText('共 1 条')).toBeVisible();

    await page.getByRole('button', { name: '重置' }).click();
    await expect(page.locator(ROW_SELECTOR)).toHaveCount(5);
  });

  test('view dialog loads row detail through the mock data layer', async ({ page }) => {
    const dialog = page.locator('[data-slot="dialog-surface"]');
    await page.locator(ROW_SELECTOR).first().getByRole('button', { name: '查看' }).click();

    await expect(dialog).toBeVisible({ timeout: 5_000 });
    await expect(dialog.getByText('查看-用户')).toBeVisible();
    await expect(dialog.getByText('基本信息')).toBeVisible();
    await expect(dialog.getByText('扩展信息')).toBeVisible();

    await dialog.getByRole('button', { name: '取消' }).click();
    await expect(dialog).not.toBeVisible({ timeout: 5_000 });
  });
});
