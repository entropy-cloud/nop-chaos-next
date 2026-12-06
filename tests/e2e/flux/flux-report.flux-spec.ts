/**
 * Migrated from tests/e2e/flux-report.spec.ts (Playwright).
 * Flux Report page: table rows/headers, search input, toolbar, row actions, view dialog.
 *
 * Prereqs: `pnpm build && pnpm packaging:flux`, serve apps/main/dist on 127.0.0.1:4175.
 */

interface FtLocator {
  waitFor(state?: 'attached' | 'visible' | 'hidden', opts?: { timeoutMs?: number }): Promise<void>;
  fill(value: string): Promise<void>;
  click(): Promise<void>;
  count(): Promise<number>;
  inputValue(): Promise<string>;
  text(): Promise<string>;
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
  try {
    await ft.getByText(text, { exact: false }).waitFor('visible', { timeoutMs: 15_000 });
  } catch (error) {
    const main = await ft
      .evaluate<string>(
        '(document.querySelector("#main-content") || document.body).innerText.slice(0, 300)',
      )
      .catch(() => 'n/a');
    const diags = await ft
      .evaluate<string[]>(
        '(window.__fluxDebug || []).filter((e) => e.phase === "diagnostic").slice(-6).map((e) => e.message)',
      )
      .catch(() => []);
    throw new Error(`text not visible: ${text}; main="${main}"; diags=${JSON.stringify(diags)}`, {
      cause: error,
    });
  }
}

export default async function fluxReport(ft: Ft) {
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
      const b = Array.from(document.querySelectorAll('button')).find((x) => (x.textContent || '').trim() === 'Flux Report');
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
    await ft.goto('http://127.0.0.1:4175/#/flux-report');
  }
  await ft.goto('http://127.0.0.1:4175/#/flux-report');

  await visible(ft, 'Flux Report Demo');

  const rows = await ft.locator('tbody tr[data-slot="table-row"]').count();
  if (rows !== 6) throw new Error(`expected 6 report rows, got ${rows}`);

  for (const header of ['Report ID', 'Title', 'Author', 'Status', 'Views']) {
    await visible(ft, header);
  }

  // Search input resolved via its label (ft has no getByLabel).
  const searchId = await ft.evaluate<string | null>(`(function(){
    const label = Array.from(document.querySelectorAll('label')).find((l) => (l.textContent || '').includes('Search'));
    const input = label && (label.htmlFor ? document.getElementById(label.htmlFor) : label.querySelector('input'));
    return input ? input.id : null;
  })()`);
  if (!searchId) throw new Error('Search input not found');
  const search = ft.locator(`#${searchId}`);
  await search.fill('Sales');
  const value = await search.inputValue();
  if (value !== 'Sales') throw new Error(`search value not applied: ${value}`);

  await ft.getByRole('button', { name: /Export All/ }).waitFor('visible');

  // First row View button → detail dialog.
  await ft.evaluate(`(function(){
    const row = document.querySelector('tbody tr[data-slot="table-row"]');
    const btn = row && Array.from(row.querySelectorAll('button')).find((b) => (b.textContent || '').trim() === 'View');
    if (btn) btn.click();
  })()`);
  const dialog = ft.locator('[data-slot="dialog-surface"]');
  await dialog.waitFor('visible', { timeoutMs: 5_000 });
  await visible(ft, 'Report Detail');
}
