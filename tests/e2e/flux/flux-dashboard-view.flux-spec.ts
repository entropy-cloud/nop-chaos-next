/**
 * Migrated from tests/e2e/flux-dashboard-view.spec.ts (Playwright).
 * JSON-defined operations dashboard via menu pageType=flux + schemaPath.
 *
 * Prereqs: `pnpm build && pnpm packaging:flux`, serve apps/main/dist on 127.0.0.1:4175.
 */

interface FtLocator {
  waitFor(state?: 'attached' | 'visible' | 'hidden', opts?: { timeoutMs?: number }): Promise<void>;
  fill(value: string): Promise<void>;
  count(): Promise<number>;
}

interface Ft {
  addInitScript(source: string): Promise<void>;
  goto(url: string): Promise<void>;
  evaluate<T = unknown>(expression: string): Promise<T>;
  locator(selector: string, options?: { timeoutMs?: number }): FtLocator;
}

/**
 * Browser emits `ResizeObserver loop completed with undelivered notifications`
 * from flux renderer `ResizeObserver` callbacks under layout churn (no app-side
 * `ResizeObserver` call site to patch in `apps/main`; chart renderers are inside
 * `@nop-chaos/flux`). Known Chromium noise. **Narrow** scope: match only this
 * exact message; real renderer `console.error` / uncaught errors still fail.
 */
export const ignoreConsoleErrors = (entry: { message: string }): boolean =>
  entry.message.includes('ResizeObserver loop completed with undelivered notifications');

async function clickSidebar(ft: Ft, label: string): Promise<void> {
  for (let i = 0; i < 60; i += 1) {
    const ok = await ft.evaluate<boolean>(`(function(){
      const b = Array.from(document.querySelectorAll('button')).find((x) => (x.textContent || '').trim() === ${JSON.stringify(label)});
      if (!b) return false;
      b.click();
      return true;
    })()`);
    if (ok) return;
    await ft
      .locator('#__never__', { timeoutMs: 500 })
      .waitFor('attached')
      .catch(() => undefined);
  }
  throw new Error(`sidebar entry not found: ${label}`);
}

async function assertText(ft: Ft, text: string): Promise<void> {
  // Match elements whose own text contains the value (flux renders many texts
  // inside wrapper nodes with children, so leaf-only matching is too strict).
  const found = await ft.evaluate<boolean>(`(function(){
    const t = ${JSON.stringify(text)};
    return Array.from(document.querySelectorAll('body *')).some((e) =>
      (e.textContent || '').includes(t));
  })()`);
  if (!found) throw new Error(`text not found: ${text}`);
}

export default async function fluxDashboardView(ft: Ft) {
  await ft.goto('http://127.0.0.1:4175/#/auth/login');
  const needsLogin = await ft.evaluate<boolean>(
    'Boolean(document.querySelector("#login-username"))',
  );
  if (needsLogin) {
    await ft.locator('#login-username', { timeoutMs: 10_000 }).fill('nop');
    await ft.locator('#login-password', { timeoutMs: 10_000 }).fill('123');
    await ft.evaluate(
      `(function(){const b=document.querySelector('button[type=submit]');b&&b.click();})()`,
    );
    await ft.locator('#login-username', { timeoutMs: 15_000 }).waitFor('hidden');
    await ft.locator('button', { timeoutMs: 15_000 }).waitFor('attached');
  }

  await clickSidebar(ft, 'Flux 实页:运营总览');
  await assertText(ft, '运营总览');

  // KPI metrics matching the builtin dashboard 7d snapshot.
  // Wait for KPI content to settle (chart data loads async).
  for (let i = 0; i < 60; i += 1) {
    const ready = await ft.evaluate<boolean>('document.body.innerText.includes("31.2K")');
    if (ready) break;
    await ft
      .locator('#__never__', { timeoutMs: 500 })
      .waitFor('attached')
      .catch(() => undefined);
  }

  for (const [label, value] of [
    ['今日总请求数', '31.2K'],
    ['最近 24 小时成功率', '96.9%'],
    ['平均响应时间', '174ms'],
    ['活跃会话数', '546'],
  ]) {
    await assertText(ft, label);
    await assertText(ft, value);
  }
  await assertText(ft, '较上一周期请求规模');

  // Chart panels + canvas count (event list is a card list, not a canvas).
  for (const title of [
    '请求 / 成功 / 错误趋势',
    '重要事件列表',
    '请求量与成功率组合图',
    '错误类型占比',
    '渠道贡献堆叠图',
    '业务能力雷达图',
  ]) {
    await assertText(ft, title);
  }
  const canvasCount = await ft.evaluate<number>('document.querySelectorAll("canvas").length');
  if (canvasCount < 5) throw new Error(`expected >=5 canvases, got ${canvasCount}`);

  // Recent events list through the schema body.
  await assertText(ft, '模型网关出现间歇性超时，自动切换至备用池。');
  await assertText(ft, '订单工作流 v2.1 已发布并同步至生产影子环境。');
  await assertText(ft, '处理中');
}
