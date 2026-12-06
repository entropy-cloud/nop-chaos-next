/**
 * Migrated from tests/e2e/flux-real-schema-mock.spec.ts (Playwright).
 * Diagnostic-only dump of Flux Demo rendered state; returns the info object
 * (flux-test specs are browser-bundled and cannot write files; original wrote /tmp).
 *
 * Prereqs: apps/main/dist built and served on 127.0.0.1:4175.
 */

interface FtLocator {
  waitFor(state?: 'attached' | 'visible' | 'hidden', opts?: { timeoutMs?: number }): Promise<void>;
  fill(value: string): Promise<void>;
  click(): Promise<void>;
}

interface Ft {
  goto(url: string): Promise<void>;
  evaluate<T = unknown>(expression: string): Promise<T>;
  locator(selector: string, options?: { timeoutMs?: number }): FtLocator;
  getByRole(role: string, options?: { name?: RegExp }): FtLocator;
}

export default async function fluxRealSchemaMock(ft: Ft) {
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
  // settle without networkidle: wait for CRUD or a stable shell
  await ft
    .locator('.nop-crud', { timeoutMs: 15_000 })
    .waitFor('visible')
    .catch(() => undefined);

  const info = await ft.evaluate<{
    url: string;
    bodyText: string;
    mainHTML: string;
    fluxSlots: number;
    nopCrud: number;
    hasError: boolean;
  }>(`(function(){
    const main = document.querySelector('#main-content, main');
    return {
      url: location.href,
      bodyText: document.body.innerText.slice(0, 400),
      mainHTML: main ? main.innerHTML.slice(0, 600) : '(no main)',
      fluxSlots: document.querySelectorAll('[data-slot]').length,
      nopCrud: document.querySelectorAll('.nop-crud').length,
      hasError: /error|失败|exception/i.test(document.body.innerText.slice(0, 2000)),
    };
  })()`);

  return info;
}
