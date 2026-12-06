/**
 * Migrated from tests/e2e/flux-complex-form.spec.ts (Playwright + FluxAdapter).
 * Flux complex form: page-level tabs, sub-table, form dialog.
 *
 * Prereqs: apps/main/dist built and served on 127.0.0.1:4175.
 */

interface FtLocator {
  waitFor(state?: 'attached' | 'visible' | 'hidden', opts?: { timeoutMs?: number }): Promise<void>;
  fill(value: string): Promise<void>;
  click(): Promise<void>;
  inputValue(): Promise<string>;
  count(): Promise<number>;
}

interface Ft {
  addInitScript(source: string): Promise<void>;
  goto(url: string): Promise<void>;
  evaluate<T = unknown>(expression: string): Promise<T>;
  locator(selector: string, options?: { timeoutMs?: number }): FtLocator;
  getByRole(role: string, options?: { name?: RegExp }): FtLocator;
  getByText(text: string | RegExp, options?: { exact?: boolean }): FtLocator;
}

async function loginAndOpen(ft: Ft) {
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
      `(function(){const b=Array.from(document.querySelectorAll('button')).find((x)=>(x.textContent||'').trim()==='Flux Complex Form');if(!b)return false;b.click();return true;})()`,
    );
    if (ok) break;
    await ft
      .locator('#__never__', { timeoutMs: 500 })
      .waitFor('attached')
      .catch(() => undefined);
  }
}

async function switchToTab(ft: Ft, tabLabel: string): Promise<void> {
  await ft.evaluate(`(function(){
    const triggers = Array.from(document.querySelectorAll('[data-slot="tabs-trigger"]'));
    const t = triggers.find((x) => (x.textContent || '').trim() === ${JSON.stringify(tabLabel)});
    if (t) t.click();
  })()`);
  // wait until target panel visible
  for (let i = 0; i < 20; i += 1) {
    const visible = await ft.evaluate<boolean>(
      `Boolean(document.querySelector('[data-slot="tabs-content"]:not([hidden])'))`,
    );
    if (visible) return;
    await ft
      .locator('#__never__', { timeoutMs: 250 })
      .waitFor('attached')
      .catch(() => undefined);
  }
}

export default async function fluxComplexForm(ft: Ft) {
  await loginAndOpen(ft);
  await ft
    .locator('[data-slot="tabs-content"]:not([hidden])')
    .waitFor('visible', { timeoutMs: 10_000 })
    .catch(() => undefined);

  // --- Home → CRUD → Dashboard tabs ---
  const homeText = await ft.evaluate<boolean>(`document.body.innerText.includes('Home tab')`);
  if (!homeText) throw new Error('Home tab not shown initially');

  await switchToTab(ft, 'CRUD');
  await ft
    .locator('[data-slot="tabs-content"]:not([hidden]) .nop-crud')
    .waitFor('visible', { timeoutMs: 5_000 })
    .catch(() => undefined);
  const crudInCrud = await ft.evaluate<number>(
    `document.querySelectorAll('[data-slot="tabs-content"]:not([hidden]) .nop-crud').length`,
  );
  if (crudInCrud < 1) throw new Error('CRUD not shown in CRUD tab');

  await switchToTab(ft, 'Dashboard');
  const crudInDash = await ft.evaluate<number>(
    `document.querySelectorAll('[data-slot="tabs-content"]:not([hidden]) .nop-crud').length`,
  );
  if (crudInDash < 1) throw new Error('CRUD not shown in Dashboard tab');

  // --- sub-table inside Dashboard tab ---
  const dashInfo = await ft.evaluate<string>(`(function(){
    const panels = Array.from(document.querySelectorAll('[data-slot="tabs-content"]:not([hidden])'));
    const p = panels[panels.length - 1];
    return JSON.stringify({ text: p ? p.innerText.slice(0, 200) : '', panels: panels.length, body: document.body.innerText.includes('Revenue') });
  })()`);
  // sub-table (nested CRUD) visible in Dashboard tab
  const subVisible = await ft.evaluate<number>(
    `document.querySelectorAll('[data-slot="tabs-content"]:not([hidden]) .nop-crud').length`,
  );
  const dashOk = subVisible >= 1;
  if (!dashOk) throw new Error(`sub-table CRUD not found in Dashboard tab; info=${dashInfo}`);

  // --- FormDialog: open, setField, submit trigger ---
  await switchToTab(ft, 'CRUD');
  await ft.evaluate(
    `(function(){const b=Array.from(document.querySelectorAll('button')).find((x)=>(x.textContent||'').trim()==='Open Form Dialog');if(b)b.click();})()`,
  );
  await ft.locator('[data-slot="dialog-surface"]').waitFor('visible', { timeoutMs: 5_000 });

  // setField name
  await ft.evaluate(`(function(){
    const input = document.querySelector('#name-control');
    if (input) {
      const setter = Object.getOwnPropertyDescriptor(window.HTMLInputElement.prototype, 'value').set;
      setter.call(input, 'Test Name');
      input.dispatchEvent(new Event('input', { bubbles: true }));
      input.dispatchEvent(new Event('change', { bubbles: true }));
    }
  })()`);
  const nameValue = await ft.locator('#name-control').inputValue();
  if (nameValue !== 'Test Name') throw new Error(`name not applied: ${nameValue}`);

  // setField featured (switch)
  await ft.evaluate(`(function(){
    const sw = document.querySelector('[data-slot="switch-wrapper"]:has(#featured-control) [role="switch"]');
    if (sw && sw.getAttribute('aria-checked') !== 'true') sw.click();
  })()`);
  const checked = await ft.evaluate<string | null>(
    `document.querySelector('[data-slot="switch-wrapper"]:has(#featured-control) [role="switch"]')?.getAttribute('aria-checked')`,
  );
  if (checked !== 'true') throw new Error(`featured switch not on: ${checked}`);
}
