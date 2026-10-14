import { expect } from '@playwright/test';
import type { Page } from '@playwright/test';
import { mockLogin, test, getEngineType } from '@nop-chaos/e2e-shared';

// flux-dashboard-view：与内置 dashboard 同一份数据的 flux JSON 动态加载实现。
// 标准机制：menu-config.json 挂 pageType=flux + schemaPath=/data/flux-dashboard-view.json，
// RouteRenderer → FluxRouteRenderer 按 schemaPath 加载 public/data 下的 JSON。
// 断言全部走渲染结果语义（KPI 数值 / 图表 canvas 数量 / 事件列表），不拦截网络。

const MENU_TITLE = 'Flux 实页:运营总览';

async function openDashboardView(page: Page) {
  await expect(page.getByRole('button', { name: MENU_TITLE })).toBeVisible({ timeout: 15_000 });
  await page.getByRole('button', { name: MENU_TITLE }).click();
  await expect(page.getByText('运营总览', { exact: true })).toBeVisible({ timeout: 15_000 });
}

test.describe('flux dashboard view (JSON-defined operations dashboard)', () => {
  test.beforeEach(async ({ page }) => {
    test.skip(getEngineType() !== 'flux', 'Flux-only test');
    await mockLogin(page, { mockMenuRoutes: false });
    await openDashboardView(page);
  });

  test('renders KPI metrics matching the builtin dashboard 7d snapshot', async ({ page }) => {
    const expectations: Array<[string, string]> = [
      ['今日总请求数', '31.2K'],
      ['最近 24 小时成功率', '96.9%'],
      ['平均响应时间', '174ms'],
      ['活跃会话数', '546'],
    ];
    for (const [label, value] of expectations) {
      await expect(page.getByText(label).first()).toBeVisible();
      await expect(page.getByText(value, { exact: true })).toBeVisible();
    }
    await expect(page.getByText('较上一周期请求规模')).toBeVisible();
  });

  test('renders the five echarts panels of the builtin dashboard', async ({ page }) => {
    for (const title of [
      '请求 / 成功 / 错误趋势',
      '重要事件列表',
      '请求量与成功率组合图',
      '错误类型占比',
      '渠道贡献堆叠图',
      '业务能力雷达图',
    ]) {
      await expect(page.getByText(title).first()).toBeVisible();
    }
    // 5 个图表面板（事件列表是卡片列表，非 canvas）
    await expect(
      page.locator('.nop-chart canvas, [class*=echarts] canvas, canvas').first(),
    ).toBeVisible();
    const canvasCount = await page.locator('canvas').count();
    expect(canvasCount).toBeGreaterThanOrEqual(5);
  });

  test('renders the recent events list through the schema body', async ({ page }) => {
    await expect(page.getByText('模型网关出现间歇性超时，自动切换至备用池。')).toBeVisible();
    await expect(page.getByText('订单工作流 v2.1 已发布并同步至生产影子环境。')).toBeVisible();
    await expect(page.getByText('处理中')).toBeVisible();
  });
});
