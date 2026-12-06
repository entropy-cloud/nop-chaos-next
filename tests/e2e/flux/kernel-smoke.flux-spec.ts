/**
 * First flux-test spec (kernel smoke).
 *
 * Verifies the host-owned nop-debugger integration in the real apps/main app:
 * - the packaged artifact (apps/main/dist/debugger/nop-flux-debugger.mjs) loads
 * - window.__NOP_DEBUGGER_API__ is exposed under the runtime flag
 * - CID inspection works on a rendered [data-cid] element
 *
 * Prereqs: `pnpm build && pnpm packaging:flux`, then serve apps/main/dist on
 * 127.0.0.1:4175. Run with `CHROME_PATH=... pnpm test:flux -- --spec tests/e2e/flux/kernel-smoke.flux-spec.ts`.
 *
 * NOTE: `ft.kernel.attached` is a snapshot taken when the driver installs, before
 * the host creates the kernel, so it may read false even though the API is live;
 * semantic operations (inspect / expect) resolve the API dynamically.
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
}

export default async function kernelSmoke(ft: Ft) {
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

  // Sidebar entries are buttons; wait until they exist, then click via the SPA.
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
  await ft.locator('.nop-crud', { timeoutMs: 15_000 }).waitFor('visible');

  // Kernel is created asynchronously by the host after first flux render.
  let ready = false;
  for (let i = 0; i < 20; i += 1) {
    ready = await ft.evaluate<boolean>('Boolean(window.__NOP_DEBUGGER_API__)');
    if (ready) break;
    await ft
      .locator('#__never__', { timeoutMs: 500 })
      .waitFor('attached')
      .catch(() => undefined);
  }
  if (!ready) throw new Error('kernel never exposed __NOP_DEBUGGER_API__');

  const inspected = await ft.evaluate<{ cid: number | string } | null>(`(function(){
    const api = window.__NOP_DEBUGGER_API__;
    const el = document.querySelector('[data-cid]');
    if (!api || !el) return null;
    const r = api.inspectByElement(el);
    return r ? { cid: r.cid } : null;
  })()`);

  if (!inspected) throw new Error('inspectByElement returned no result for a [data-cid] element');
  return { cid: inspected.cid };
}
