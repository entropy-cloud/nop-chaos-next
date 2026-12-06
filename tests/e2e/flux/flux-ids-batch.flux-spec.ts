/**
 * Migrated from tests/e2e/flux-ids-batch.spec.ts (Playwright).
 * Batch-delete ${ids} binding regression: selected row ids sent, not empty string.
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
}

export default async function fluxIdsBatch(ft: Ft) {
  // Capture outgoing requests without Playwright page.on.
  await ft.addInitScript(`window.__BATCH_REQS__ = [];
const _f = window.fetch;
window.fetch = function(...args) {
  try {
    const url = String(args[0] && args[0].url || args[0] || '');
    let body = null;
    if (args[1] && typeof args[1].body === 'string') body = args[1].body;
    if (url.includes('batchDelete')) window.__BATCH_REQS__.push({ url, body });
  } catch {}
  return _f.apply(this, args);
};`);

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

  // Navigate to the verification page.
  for (let i = 0; i < 60; i += 1) {
    const ok = await ft.evaluate<boolean>(`(function(){
      const b = Array.from(document.querySelectorAll('button')).find((x) => (x.textContent || '').trim() === 'Flux Batch ids 验证');
      if (!b) return false;
      b.click();
      return true;
    })()`);
    if (ok) break;
    await ft
      .locator('#__never__', { timeoutMs: 500 })
      .waitFor('attached')
      .catch(() => undefined);
  }
  await ft
    .getByText('Batch Delete ids 验证页', { exact: false })
    .waitFor('visible', { timeoutMs: 15_000 });

  // 4 checkboxes: header select-all + 3 row checkboxes; select two rows.
  const checkboxes = ft.locator('[data-slot="checkbox"]');
  const cbCount = await checkboxes.count();
  if (cbCount !== 4) throw new Error(`expected 4 checkboxes, got ${cbCount}`);
  // select two rows via real DOM clicks
  await ft.evaluate(
    `(function(){const c=Array.from(document.querySelectorAll('[data-slot="checkbox"]')); if(c[1])c[1].click();})()`,
  );
  await ft.evaluate(
    `(function(){const c=Array.from(document.querySelectorAll('[data-slot="checkbox"]')); if(c[2])c[2].click();})()`,
  );

  // Batch delete button becomes enabled, then click.
  await ft.getByRole('button', { name: /批量删除/ }).waitFor('visible');
  await ft.evaluate(
    `(function(){const b=Array.from(document.querySelectorAll('button')).find((x)=>(x.textContent||'').includes('批量删除')); if(b&&!b.disabled)b.click();})()`,
  );

  // Poll for the captured batchDelete request.
  let captured: { url: string; body: string | null } | null = null;
  for (let i = 0; i < 40; i += 1) {
    captured = await ft.evaluate<{ url: string; body: string | null } | null>(
      '(window.__BATCH_REQS__ && window.__BATCH_REQS__[0]) || null',
    );
    if (captured) break;
    await ft
      .locator('#__never__', { timeoutMs: 250 })
      .waitFor('attached')
      .catch(() => undefined);
  }
  if (!captured) throw new Error('no batchDelete request captured');

  const allText = `${captured.url} ${captured.body ?? ''}`;
  if (!allText.includes('1') || !allText.includes('2')) {
    throw new Error(`ids [1,2] not present in request: ${allText.slice(0, 300)}`);
  }
  if (/ids=(%22%22|\[""\]|&)/.test(allText)) {
    throw new Error(`empty-string ids regression: ${allText.slice(0, 300)}`);
  }
}
