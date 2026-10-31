import { expect } from '@playwright/test';
import {
  test,
  getEngineType,
  mockLogin as login,
  enableFluxStrictValidation,
  dumpFluxDebug,
  assertNoFluxSchemaDiagnostics,
} from '@nop-chaos/e2e-shared';

// V0 诊断通道闭环：flux 编译期 schema diagnostic（如 button 用了错误契约 `text`）
// 必须经宿主 reportSchemaDiagnostics 写入 window.__fluxDebug（phase=diagnostic），
// 使页面契约错误可被 e2e 断言，而不是只落在浏览器 console。
// 编译诊断只在严格校验下上报（enableFluxStrictValidation）。
test.describe('flux schema diagnostics channel', () => {
  test.beforeEach(async ({ page }) => {
    test.skip(getEngineType() !== 'flux', 'Flux-only test');
    await enableFluxStrictValidation(page);
  });

  test('deliberate button.text contract error surfaces as compile diagnostic in fluxDebug', async ({
    page,
  }) => {
    await page.route('**/data/flux-demo.json', (route) =>
      route.fulfill({
        contentType: 'application/json',
        body: JSON.stringify({
          type: 'page',
          title: 'Diagnostic Probe',
          body: [{ type: 'button', text: 'wrong-contract' }],
        }),
      }),
    );
    await login(page, { mockMenuRoutes: false });
    await expect(page.getByRole('button', { name: 'Flux Demo' })).toBeVisible({ timeout: 15_000 });
    await page.getByRole('button', { name: 'Flux Demo' }).click();

    await expect
      .poll(() => dumpFluxDebug(page).then((d) => d.diagnostics), { timeout: 15_000 })
      .not.toHaveLength(0);
    const dump = await dumpFluxDebug(page);
    expect(dump.diagnostics.some((e) => (e.message ?? '').includes('"text"'))).toBe(true);
    await expect(assertNoFluxSchemaDiagnostics(page)).rejects.toThrow(/flux-diagnostics-gate/);
  });

  test('clean schema passes the zero-diagnostic gate and renders', async ({ page }) => {
    await page.route('**/data/flux-demo.json', (route) =>
      route.fulfill({
        contentType: 'application/json',
        body: JSON.stringify({
          type: 'page',
          title: 'Clean Probe',
          body: [{ type: 'button', label: 'clean-probe-ok' }],
        }),
      }),
    );
    await login(page, { mockMenuRoutes: false });
    await expect(page.getByRole('button', { name: 'Flux Demo' })).toBeVisible({ timeout: 15_000 });
    await page.getByRole('button', { name: 'Flux Demo' }).click();
    await expect(page.getByRole('button', { name: 'clean-probe-ok' })).toBeVisible({
      timeout: 15_000,
    });

    const hits = await assertNoFluxSchemaDiagnostics(page);
    expect(hits).toEqual([]);
  });
});
