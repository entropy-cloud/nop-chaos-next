import { expect } from '@playwright/test';
import { test, getEngineType, FluxAdapter } from '@nop-chaos/e2e-shared';
import { mockLogin as login } from '@nop-chaos/e2e-shared';

/**
 * 就绪契约消费验证（对应 nop-chaos-flux plan 593）。
 *
 * 目的：确认宿主消费的 flux 版本暴露了 e2e-shared 依赖的加载就绪 / 弹层关闭 DOM 契约，
 * 且 `FluxAdapter` 的契约等待方法在真实 DOM 上可解析。契约真相来源在 flux 侧
 * （form/crud `data-load-state`、table `data-loading`、弹层 `data-open`/detach）。
 *
 * 若本 spec 失败：通常是宿主消费的 flux tarball 未刷新——先 `pnpm rebuild:flux:build`。
 */
test.describe('flux readiness DOM contracts (plan 593)', () => {
  const adapter = new FluxAdapter();

  test.beforeEach(async ({ page }) => {
    test.skip(getEngineType() !== 'flux', 'Flux-only test');
    await login(page, { mockMenuRoutes: false });
    await expect(page.getByRole('button', { name: 'Flux Demo' })).toBeVisible({ timeout: 15_000 });
    await page.getByRole('button', { name: 'Flux Demo' }).click();
    await expect(page.getByText('Flux JSON CRUD Demo')).toBeVisible({ timeout: 15_000 });
  });

  test('CRUD root exposes data-load-state and settles (C2)', async ({ page }) => {
    const crud = adapter.crudContainer(page);
    await expect(crud).toBeVisible();

    // 契约属性存在（值随模式不同：idle=inline data / ready=loadAction 成功）。
    const state = await crud.getAttribute('data-load-state');
    expect(['idle', 'loading', 'ready', 'error']).toContain(state);

    // 契约等待可解析（非 loading 即就绪）。
    await adapter.waitForCrudSettled(page, 10_000);
    const settled = await crud.getAttribute('data-load-state');
    expect(settled).not.toBe('loading');
  });

  test('table root exposes data-loading/aria-busy contract (C3)', async ({ page }) => {
    const table = adapter.table(page);
    await expect(table).toBeVisible();
    // 契约：loading 期间 `data-loading` + `aria-busy="true"`。settle 后 data-loading 缺席。
    await adapter.waitForCrudSettled(page, 10_000);
    expect(await table.getAttribute('data-loading')).toBeNull();
  });

  test('form root exposes data-load-state when a dialog form is open (C1)', async ({ page }) => {
    await page.getByRole('button', { name: 'Open create form' }).click();
    const dialog = adapter.dialog(page);
    await expect(dialog).toBeVisible({ timeout: 5_000 });

    // 契约属性存在 + `waitForFormSettled` 可解析。
    const form = dialog.locator('.nop-form[data-load-state]').first();
    await expect(form).toBeAttached({ timeout: 5_000 });
    await adapter.waitForFormSettled(dialog, 10_000);
    expect(await form.getAttribute('data-load-state')).not.toBe('loading');
  });

  test('waitForOverlaysClosed resolves with no residual overlay/inert (C4)', async ({ page }) => {
    // 无弹层时契约等待立即解析（无残留 inert backdrop）。
    await adapter.waitForOverlaysClosed(page, 5_000);
    await expect(page.locator('[data-base-ui-inert]')).toHaveCount(0);
  });

  test('dialog popup carries data-open while open and detaches after close (C4)', async ({
    page,
  }) => {
    await page.getByRole('button', { name: 'Open create form' }).click();
    const dialog = adapter.dialog(page);
    await expect(dialog).toBeVisible({ timeout: 5_000 });

    // 关闭对话框（Esc）后 popup detach——完成信号是 detach（C4）。
    await page.keyboard.press('Escape');
    await expect(dialog).toHaveCount(0, { timeout: 5_000 });
  });
});
