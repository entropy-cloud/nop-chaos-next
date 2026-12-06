/**
 * Migrated from tests/e2e/flux-dashboard.spec.ts (Playwright).
 * Flux Dashboard page: title, KPI table, charts, recent orders.
 *
 * Prereqs: `pnpm build && pnpm packaging:flux`, serve apps/main/dist on 127.0.0.1:4175.
 * Run: CHROME_PATH=... pnpm test:flux --spec tests/e2e/flux/flux-dashboard.flux-spec.ts
 */

interface FtLocator {
  waitFor(state?: 'attached' | 'visible' | 'hidden', opts?: { timeoutMs?: number }): Promise<void>;
  fill(value: string): Promise<void>;
  click(): Promise<void>;
}

interface Ft {
  addInitScript(source: string): Promise<void>;
  goto(url: string): Promise<void>;
  evaluate<T = unknown>(expression: string): Promise<T>;
  locator(selector: string, options?: { timeoutMs?: number }): FtLocator;
  getByRole(role: string, options?: { name?: RegExp }): FtLocator;
  getByText(text: string | RegExp, options?: { exact?: boolean }): FtLocator;
}

async function visible(ft: Ft, text: string) {
  await ft.getByText(text, { exact: false }).waitFor('visible', { timeoutMs: 15_000 });
}

export default async function fluxDashboard(ft: Ft) {
  await ft.addInitScript('window.__FLUX_DEVTOOLS__ = true;');
  await ft.goto('http://127.0.0.1:4175/#/auth/login');
  // Reused browser may still hold a session; log in only when the form is present.
  const needsLogin = await ft.evaluate<boolean>(
    "Boolean(document.querySelector('#login-username'))",
  );
  if (needsLogin) {
    await ft.locator('#login-username', { timeoutMs: 10_000 }).fill('nop');
    await ft.locator('#login-password', { timeoutMs: 10_000 }).fill('123');
    await ft.getByRole('button', { name: /login|登录|sign in|submit/i }).click();
    await ft.locator('#login-username', { timeoutMs: 15_000 }).waitFor('hidden');
  }

  // Wait for the shell, then enter the target page via the sidebar (SPA), with
  // a direct hash fallback. Independent of leftover dialog/session state.
  await ft
    .locator('aside, nav', { timeoutMs: 30_000 })
    .waitFor('visible')
    .catch(() => undefined);
  await ft.keyboard.press('Escape').catch(() => undefined);
  let clicked = false;
  for (let i = 0; i < 60; i += 1) {
    clicked = await ft.evaluate<boolean>(`(function(){
      const b = Array.from(document.querySelectorAll('button')).find((x) => (x.textContent || '').trim() === 'Flux Dashboard');
      if (!b) return false;
      b.click();
      return true;
    })()`);
    if (clicked) break;
    await ft
      .locator('#__never__', { timeoutMs: 500 })
      .waitFor('attached')
      .catch(() => undefined);
  }
  if (!clicked) {
    await ft.goto('http://127.0.0.1:4175/#/');
    await ft.goto('http://127.0.0.1:4175/#/flux-dashboard');
  }
  await ft.goto('http://127.0.0.1:4175/#/flux-dashboard');

  await visible(ft, 'Flux Dashboard Demo');
  await visible(ft, 'KPI Overview');
  for (const text of ['Total Users', 'Total Orders', 'Revenue', 'Conversion', '1,280', '456']) {
    await visible(ft, text);
  }
  await visible(ft, 'Charts');
  for (const text of ['Jan', 'Jun', 'Sales']) {
    await visible(ft, text);
  }
  await visible(ft, 'Recent Orders');
  for (const text of ['ORD-001', 'ORD-005', 'Alice', 'Carol']) {
    await visible(ft, text);
  }
}
