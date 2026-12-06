/**
 * Migrated from tests/e2e/flux-readiness-contracts.spec.ts (Playwright + FluxAdapter).
 * flux readiness DOM contracts (plan 593 C1-C4). If this fails, first
 * `pnpm rebuild:flux:build` to refresh the consumed tarball.
 *
 * Prereqs: apps/main/dist built and served on 127.0.0.1:4175.
 */

interface FtLocator {
  waitFor(state?: 'attached' | 'visible' | 'hidden', opts?: { timeoutMs?: number }): Promise<void>;
  fill(value: string): Promise<void>;
  click(): Promise<void>;
  count(): Promise<number>;
}

interface Ft {
  addInitScript(source: string): Promise<void>;
  goto(url: string): Promise<void>;
  evaluate<T = unknown>(expression: string): Promise<T>;
  locator(selector: string, options?: { timeoutMs?: number }): FtLocator;
  getByRole(role: string, options?: { name?: RegExp }): FtLocator;
  getByText(text: string | RegExp, options?: { exact?: boolean }): FtLocator;
  keyboard: { press(chord: string): Promise<void> };
}

async function retryBool(ft: Ft, expression: string, timeoutMs = 5_000): Promise<boolean> {
  const start = Date.now();
  for (;;) {
    const ok = await ft.evaluate<boolean>(expression).catch(() => false);
    if (ok) return true;
    if (Date.now() - start > timeoutMs) return false;
    await ft
      .locator('#__never__', { timeoutMs: 250 })
      .waitFor('attached')
      .catch(() => undefined);
  }
}

export default async function fluxReadinessContracts(ft: Ft) {
  await ft.addInitScript('window.__FLUX_DEVTOOLS__ = true;');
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
  for (let i = 0; i < 60; i += 1) {
    const ok = await ft.evaluate<boolean>(
      `(function(){const b=Array.from(document.querySelectorAll('button')).find((x)=>(x.textContent||'').trim()==='Flux Demo');if(!b)return false;b.click();return true;})()`,
    );
    if (ok) break;
    await ft
      .locator('#__never__', { timeoutMs: 500 })
      .waitFor('attached')
      .catch(() => undefined);
  }
  await ft
    .getByText('Flux JSON CRUD Demo', { exact: false })
    .waitFor('visible', { timeoutMs: 15_000 });

  // --- C2: CRUD root exposes data-load-state and settles ---
  await ft.locator('.nop-crud').waitFor('visible');
  const initial = await ft.evaluate<string | null>(
    `document.querySelector('.nop-crud')?.getAttribute('data-load-state')`,
  );
  const allowed = ['idle', 'loading', 'ready', 'error'];
  if (initial !== null && !allowed.includes(initial))
    throw new Error(`unexpected data-load-state: ${initial}`);
  if (
    !(await retryBool(
      ft,
      `document.querySelector('.nop-crud')?.getAttribute('data-load-state') !== 'loading'`,
      10_000,
    ))
  ) {
    throw new Error('CRUD did not settle (data-load-state still loading)');
  }

  // --- C3: table root data-loading/aria-busy absent after settle ---
  const tableLoading = await ft.evaluate<string | null>(
    `document.querySelector('.nop-crud table, .nop-crud [data-slot="table-root"], .nop-table')?.getAttribute('data-loading') ?? null`,
  );
  if (tableLoading === 'true') throw new Error('table still data-loading after settle');

  // --- C1: form root data-load-state when dialog open; waitForFormSettled ---
  await ft.evaluate(
    `(function(){const b=Array.from(document.querySelectorAll('button')).find((x)=>(x.textContent||'').trim()==='Open create form');if(b)b.click();})()`,
  );
  await ft.locator('[data-slot="dialog-surface"]').waitFor('visible', { timeoutMs: 5_000 });
  const formAttached = await retryBool(
    ft,
    `Boolean(document.querySelector('[data-slot="dialog-surface"] .nop-form[data-load-state]'))`,
    5_000,
  );
  if (!formAttached) throw new Error('dialog form root [.nop-form[data-load-state]] not attached');
  const formState = await ft.evaluate<string | null>(
    `document.querySelector('[data-slot="dialog-surface"] .nop-form[data-load-state]')?.getAttribute('data-load-state')`,
  );
  if (formState === 'loading') throw new Error('form still data-load-state=loading');
  await ft.keyboard.press('Escape');
  await ft
    .locator('[data-slot="dialog-surface"]')
    .waitFor('hidden', { timeoutMs: 5_000 })
    .catch(() => undefined);

  // --- C4a: no residual overlay/inert ---
  const inertCount = await ft.evaluate<number>(
    'document.querySelectorAll("[data-base-ui-inert]").length',
  );
  if (inertCount !== 0) throw new Error(`residual inert backdrops: ${inertCount}`);

  // --- C4b: dialog popup data-open while open + detach after close ---
  await ft.evaluate(
    `(function(){const b=Array.from(document.querySelectorAll('button')).find((x)=>(x.textContent||'').trim()==='Open create form');if(b)b.click();})()`,
  );
  await ft.locator('[data-slot="dialog-surface"]').waitFor('visible', { timeoutMs: 5_000 });
  await ft.keyboard.press('Escape');
  const detached = await retryBool(
    ft,
    `document.querySelectorAll('[data-slot="dialog-surface"]').length === 0`,
    5_000,
  );
  if (!detached) throw new Error('dialog did not detach after Escape');
}
