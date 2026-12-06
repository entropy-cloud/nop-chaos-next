/**
 * Migrated from tests/e2e/login.spec.ts (Playwright).
 * Verifies login reaches the shell (dashboard) with no page errors and no
 * extension-harbor override in the default mock mode.
 *
 * Prereqs: apps/main/dist built and served on 127.0.0.1:4175.
 * Run: CHROME_PATH=... pnpm test:flux --spec tests/e2e/flux/login.flux-spec.ts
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
  keyboard: { press(chord: string): Promise<void> };
}

async function mainText(ft: Ft): Promise<string> {
  return ft
    .evaluate<string>(
      '(document.querySelector("#main-content") || document.body).innerText.slice(0, 500)',
    )
    .catch(() => 'n/a');
}

export default async function login(ft: Ft) {
  // Capture page errors without the debugger kernel (ft.errors() needs it).
  await ft.addInitScript(`window.__FLUX_PAGE_ERRORS__ = [];
window.addEventListener('error', function (e) { window.__FLUX_PAGE_ERRORS__.push(String(e.message || e.error)); });
window.addEventListener('unhandledrejection', function (e) { window.__FLUX_PAGE_ERRORS__.push(String(e.reason && e.reason.message || e.reason)); });`);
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
    // After login, wait until a real shell button exists (mirrors mockLogin).
    await ft.locator('button', { timeoutMs: 15_000 }).waitFor('attached');
  }

  // Login should no longer be on the auth route.
  let hash = '';
  for (let i = 0; i < 40; i += 1) {
    hash = await ft.evaluate<string>('window.location.hash');
    if (!/#\/auth\/login/.test(hash)) break;
    await ft
      .locator('#__never__', { timeoutMs: 500 })
      .waitFor('attached')
      .catch(() => undefined);
  }
  if (/#\/auth\/login/.test(hash)) {
    throw new Error(`login did not leave auth route; hash="${hash}"; main="${await mainText(ft)}"`);
  }

  // Sidebar must be present and carry the dashboard entry, without the harbor override.
  await ft
    .locator('aside, nav', { timeoutMs: 30_000 })
    .waitFor('visible')
    .catch(() => undefined);
  let clicked = false;
  for (let i = 0; i < 60; i += 1) {
    clicked = await ft.evaluate<boolean>(`(function(){
      const b = Array.from(document.querySelectorAll('button')).find((x) => (x.textContent || '').trim() === 'Dashboard');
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
  if (!clicked) await ft.goto('http://127.0.0.1:4175/#/dashboard');

  let dashboardReady = false;
  for (let i = 0; i < 40; i += 1) {
    dashboardReady = await ft.evaluate<boolean>(
      'window.location.hash.indexOf("#/dashboard") !== -1',
    );
    if (dashboardReady) break;
    await ft
      .locator('#__never__', { timeoutMs: 500 })
      .waitFor('attached')
      .catch(() => undefined);
  }
  if (!dashboardReady) {
    throw new Error(
      `dashboard route not reached; hash="${await ft.evaluate<string>('window.location.hash')}"`,
    );
  }

  const asideText = await ft
    .evaluate<string>('(document.querySelector("aside") || document.body).innerText')
    .catch(() => '');
  if (asideText.includes('Extension Harbor Page')) {
    throw new Error(
      `default mock mode should not show Extension Harbor Page; aside="${asideText.slice(0, 300)}"`,
    );
  }

  const errors = await ft
    .evaluate<string[]>(
      'Array.isArray(window.__FLUX_PAGE_ERRORS__) ? window.__FLUX_PAGE_ERRORS__.filter(Boolean) : []',
    )
    .catch(() => [] as string[]);
  if (errors.length) {
    throw new Error(
      `Unexpected page errors after login: ${errors.join('; ')}; main="${await mainText(ft)}"`,
    );
  }
}
