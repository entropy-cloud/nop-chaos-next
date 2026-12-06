/**
 * Migrated from tests/e2e/flux-complex-form.spec.ts (Playwright).
 * Flux complex form: page-level tabs (Home / CRUD / Dashboard), sub-table,
 * and FormDialog open/setField/submit.
 *
 * Prereqs: apps/main/dist built and served on 127.0.0.1:4175.
 */

interface FtKeyboard {
  press(chord: string): Promise<void>;
}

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
  keyboard: FtKeyboard;
}

async function fail(ft: Ft, message: string): Promise<never> {
  const main = await ft
    .evaluate<string>(
      '(document.querySelector("#main-content") || document.body).innerText.slice(0, 600)',
    )
    .catch(() => 'n/a');
  const diags = await ft
    .evaluate<string[]>(
      '(window.__fluxDebug || []).filter((e) => e.phase === "diagnostic").slice(-8).map((e) => e.message)',
    )
    .catch(() => []);
  throw new Error(`${message}; main="${main}"; diags=${JSON.stringify(diags)}`);
}

async function visible(ft: Ft, text: string) {
  try {
    await ft.getByText(text, { exact: false }).waitFor('visible', { timeoutMs: 15_000 });
  } catch (error) {
    await fail(ft, `text not visible: ${text}`).catch((e) => {
      throw new Error(e.message, { cause: error });
    });
  }
}

async function waitDialog(ft: Ft, tag: string) {
  try {
    await ft.locator('[data-slot="dialog-surface"]').waitFor('visible', { timeoutMs: 5_000 });
  } catch (error) {
    const main = await ft
      .evaluate<string>(
        '(document.querySelector("#main-content") || document.body).innerText.slice(0, 600)',
      )
      .catch(() => 'n/a');
    const diags = await ft
      .evaluate<string[]>(
        '(window.__fluxDebug || []).filter((e) => e.phase === "diagnostic").slice(-8).map((e) => e.message)',
      )
      .catch(() => []);
    throw new Error(`dialog not visible (${tag}); main="${main}"; diags=${JSON.stringify(diags)}`, {
      cause: error,
    });
  }
}

async function closeDialog(ft: Ft, tag: string) {
  await ft.keyboard.press('Escape');
  try {
    await ft.locator('[data-slot="dialog-surface"]').waitFor('hidden', { timeoutMs: 5_000 });
  } catch (error) {
    await fail(ft, `dialog did not close after ${tag}`).catch((e) => {
      throw new Error(e.message, { cause: error });
    });
  }
}

async function clickButton(ft: Ft, name: string) {
  const ok = await ft.evaluate<boolean>(`(function(){
    const b = Array.from(document.querySelectorAll('button')).find((x) => (x.textContent || '').trim() === ${JSON.stringify(name)});
    if (!b) return false;
    b.click();
    return true;
  })()`);
  if (!ok) await fail(ft, `button not found: ${name}`);
}

async function switchToTab(ft: Ft, label: string) {
  let ok = false;
  for (let i = 0; i < 40; i += 1) {
    ok = await ft.evaluate<boolean>(`(function(){
      const t = Array.from(document.querySelectorAll('[role="tab"]')).find((x) => (x.textContent || '').trim() === ${JSON.stringify(label)});
      if (!t) return false;
      t.click();
      return true;
    })()`);
    if (ok) break;
    await ft
      .locator('#__never__', { timeoutMs: 500 })
      .waitFor('attached')
      .catch(() => undefined);
  }
  if (!ok) await fail(ft, `tab not found: ${label}`);
}

async function activeTabText(ft: Ft): Promise<string> {
  return ft.evaluate<string>(`(function(){
    const panels = Array.from(document.querySelectorAll('[role="tabpanel"]'));
    const panel = panels.find((p) => p.checkVisibility ? p.checkVisibility() : p.offsetParent !== null) || panels[panels.length - 1];
    return panel ? panel.innerText : '';
  })()`);
}

export default async function fluxComplexForm(ft: Ft) {
  await ft.addInitScript('window.__FLUX_DEVTOOLS__ = true;');
  await ft.goto('http://127.0.0.1:4175/#/auth/login');
  const needsLogin = await ft.evaluate<boolean>(
    "Boolean(document.querySelector('#login-username'))",
  );
  if (needsLogin) {
    await ft.locator('#login-username', { timeoutMs: 10_000 }).fill('nop');
    await ft.locator('#login-password', { timeoutMs: 10_000 }).fill('123');
    await ft.getByRole('button', { name: /login|登录|sign in|submit/i }).click();
    await ft.locator('#login-username', { timeoutMs: 15_000 }).waitFor('hidden');
  }
  await ft
    .locator('aside, nav', { timeoutMs: 30_000 })
    .waitFor('visible')
    .catch(() => undefined);
  await ft.keyboard.press('Escape').catch(() => undefined);
  let clicked = false;
  for (let i = 0; i < 60; i += 1) {
    clicked = await ft.evaluate<boolean>(`(function(){
      const b = Array.from(document.querySelectorAll('button')).find((x) => (x.textContent || '').trim() === 'Flux Complex Form');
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
    await ft.goto('http://127.0.0.1:4175/#/flux-complex-form');
  }
  await ft.goto('http://127.0.0.1:4175/#/flux-complex-form');
  await visible(ft, 'Home tab — no CRUD here');

  // switchToTab: Home → CRUD → Dashboard
  await switchToTab(ft, 'CRUD');
  await ft.locator('.nop-crud').waitFor('visible', { timeoutMs: 5_000 });
  await visible(ft, 'Item A');
  await switchToTab(ft, 'Dashboard');
  await ft.locator('.nop-crud').waitFor('visible', { timeoutMs: 5_000 });
  await visible(ft, 'Revenue');
  await visible(ft, '100K');

  // subTable: dashboard CRUD inside Dashboard tab
  const tableText = await activeTabText(ft);
  if (!tableText.includes('Revenue') || !tableText.includes('100K')) {
    await fail(ft, `dashboard subtable missing values: ${tableText.slice(0, 300)}`);
  }

  // FormDialog: open, setField, and submit
  await switchToTab(ft, 'CRUD');
  await ft.locator('.nop-crud').waitFor('visible', { timeoutMs: 5_000 });
  await clickButton(ft, 'Open Form Dialog');
  await waitDialog(ft, 'simple form');
  await visible(ft, 'Simple Form');

  const nameControl = await ft.evaluate<string | null>(`(function(){
    const el = document.querySelector('#name-control');
    return el ? '#name-control' : null;
  })()`);
  if (!nameControl) await fail(ft, 'name control not found in form dialog');
  await ft.locator(nameControl).fill('Test Name');
  const nameValue = await ft.locator(nameControl).inputValue();
  if (nameValue !== 'Test Name') await fail(ft, `name field not applied: ${nameValue}`);

  // setField('featured', true) → click the switch and verify aria-checked
  const featuredSwitched = await ft.evaluate<boolean>(`(function(){
    const sw = document.querySelector('[data-slot="switch-wrapper"]:has(#featured-control) [role="switch"]')
      || document.querySelector('#featured-control-label [role="switch"]')
      || document.querySelector('[role="switch"][aria-label="Featured"]');
    if (!sw) return false;
    sw.click();
    return true;
  })()`);
  if (!featuredSwitched) await fail(ft, 'featured switch not found');
  let checked = false;
  for (let i = 0; i < 10; i += 1) {
    checked = await ft.evaluate<boolean>(`(function(){
      const sw = document.querySelector('[data-slot="switch-wrapper"]:has(#featured-control) [role="switch"]')
        || document.querySelector('#featured-control-label [role="switch"]')
        || document.querySelector('[role="switch"][aria-label="Featured"]');
      return Boolean(sw && sw.getAttribute('aria-checked') === 'true');
    })()`);
    if (checked) break;
    await ft
      .locator('#__never__', { timeoutMs: 500 })
      .waitFor('attached')
      .catch(() => undefined);
  }
  if (!checked) await fail(ft, 'featured switch did not become checked');

  await clickButton(ft, 'Submit');
  await closeDialog(ft, 'submit');
}
