/**
 * Migrated from tests/e2e/sidebar-user-menu.spec.ts (Playwright).
 * Sidebar user menu: open, show user info, navigate to settings/theme/language,
 * and logout back to login.
 *
 * Prereqs: apps/main/dist built and served on 127.0.0.1:4175.
 * Run: CHROME_PATH=... pnpm test:flux --spec tests/e2e/flux/sidebar-user-menu.flux-spec.ts
 */

interface FtLocator {
  waitFor(state?: 'attached' | 'visible' | 'hidden', opts?: { timeoutMs?: number }): Promise<void>;
  fill(value: string): Promise<void>;
}

interface Ft {
  addInitScript(source: string): Promise<void>;
  goto(url: string): Promise<void>;
  evaluate<T = unknown>(expression: string): Promise<T>;
  locator(selector: string, options?: { timeoutMs?: number }): FtLocator;
  test(name: string, fn: () => Promise<void> | void): Promise<void>;
}

const BASE = 'http://127.0.0.1:4175';

async function yieldTurn(ft: Ft): Promise<void> {
  await ft
    .locator('#__never__', { timeoutMs: 500 })
    .waitFor('attached')
    .catch(() => undefined);
}

async function mainText(ft: Ft): Promise<string> {
  return ft
    .evaluate<string>(
      '(document.querySelector("#main-content") || document.body).innerText.slice(0, 400)',
    )
    .catch(() => 'n/a');
}

async function ensureLogin(ft: Ft) {
  await ft.goto(`${BASE}/#/auth/login`);
  let needsLogin = false;
  for (let i = 0; i < 40; i += 1) {
    needsLogin = await ft.evaluate<boolean>('Boolean(document.querySelector("#login-username"))');
    if (needsLogin) break;
    await yieldTurn(ft);
  }
  if (needsLogin) {
    await ft.locator('#login-username', { timeoutMs: 10_000 }).fill('nop');
    await ft.locator('#login-password', { timeoutMs: 10_000 }).fill('123');
    await ft.evaluate(
      `(function(){const b=document.querySelector('button[type=submit]');b&&b.click();})()`,
    );
    await ft.locator('#login-username', { timeoutMs: 15_000 }).waitFor('hidden');
  }
  // The user-menu trigger renders after the shell/user info settles.
  for (let i = 0; i < 40; i += 1) {
    const ok = await ft.evaluate<boolean>(
      'Boolean(document.querySelector("[data-testid=\\"sidebar-user-menu-trigger\\"]"))',
    );
    if (ok) return;
    await yieldTurn(ft);
  }
  throw new Error(`sidebar user menu trigger not found; main="${await mainText(ft)}"`);
}

async function clickTestId(ft: Ft, id: string) {
  const ok = await ft.evaluate<boolean>(
    `(function(){const e=document.querySelector('[data-testid="${id}"]');if(!e)return false;e.click();return true;})()`,
  );
  if (!ok) throw new Error(`element not found: ${id}; main="${await mainText(ft)}"`);
}

async function openMenu(ft: Ft): Promise<void> {
  await clickTestId(ft, 'sidebar-user-menu-trigger');
  for (let i = 0; i < 30; i += 1) {
    const ok = await ft.evaluate<boolean>(
      'Boolean(document.querySelector("[data-slot=\\"dropdown-menu-content\\"]"))',
    );
    if (ok) return;
    await yieldTurn(ft);
  }
  throw new Error(`dropdown did not open; main="${await mainText(ft)}"`);
}

async function assertHash(ft: Ft, suffix: string, tag: string): Promise<void> {
  for (let i = 0; i < 40; i += 1) {
    const hash = await ft.evaluate<string>('window.location.hash');
    if (hash.endsWith(suffix)) return;
    await yieldTurn(ft);
  }
  throw new Error(
    `${tag}: expected hash ending ${suffix}, got "${await ft.evaluate<string>('window.location.hash')}"; main="${await mainText(ft)}"`,
  );
}

export default async function sidebarUserMenu(ft: Ft) {
  // mockLogin seeds en-US so English label assertions stay stable.
  await ft.addInitScript(`window.localStorage.setItem('nop-language:v1','en-US');`);

  await ft.test('sidebar user menu opens, shows user info, and navigates to settings', async () => {
    await ensureLogin(ft);
    await openMenu(ft);
    const hasLabel = await ft.evaluate<boolean>(
      'Boolean(document.querySelector("[data-slot=\\"dropdown-menu-content\\"] [data-slot=\\"dropdown-menu-label\\"]"))',
    );
    if (!hasLabel) throw new Error(`user info label not rendered; main="${await mainText(ft)}"`);
    await clickTestId(ft, 'sidebar-user-menu-settings');
    await assertHash(ft, '/settings', 'settings navigation');
  });

  await ft.test('sidebar user menu navigates to theme settings', async () => {
    await ensureLogin(ft);
    await openMenu(ft);
    await clickTestId(ft, 'sidebar-user-menu-settings-theme');
    await assertHash(ft, '/settings/theme', 'theme navigation');
  });

  await ft.test('sidebar user menu navigates to language settings', async () => {
    await ensureLogin(ft);
    await openMenu(ft);
    await clickTestId(ft, 'sidebar-user-menu-settings-language');
    await assertHash(ft, '/settings/language', 'language navigation');
  });

  await ft.test('sidebar user menu logout clears session and redirects to login', async () => {
    await ensureLogin(ft);
    await openMenu(ft);
    await clickTestId(ft, 'sidebar-user-menu-logout');
    await ft.locator('[role="alertdialog"]', { timeoutMs: 10_000 }).waitFor('visible');
    const confirmed = await ft.evaluate<boolean>(`(function(){
      const b=document.querySelector('[data-slot="alert-dialog-action"]');
      if(!b)return false;b.click();return true;
    })()`);
    if (!confirmed)
      throw new Error(`Log out button not found in confirm dialog; main="${await mainText(ft)}"`);
    await assertHash(ft, '/auth/login', 'logout redirect');
  });
}
