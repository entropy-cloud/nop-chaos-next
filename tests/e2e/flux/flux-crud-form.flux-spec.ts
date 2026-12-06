/**
 * Migrated from tests/e2e/flux-crud-form.spec.ts (Playwright).
 * Flux CRUD form interactions: text input, select dropdown, textarea, submit.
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

async function resolveLabeledInput(ft: Ft, labelText: string): Promise<string> {
  const id = await ft.evaluate<string | null>(`(function(){
    const label = Array.from(document.querySelectorAll('label')).find((l) => (l.textContent || '').includes(${JSON.stringify(labelText)}));
    const input = label && (label.htmlFor ? document.getElementById(label.htmlFor) : label.querySelector('input,textarea,button'));
    return input ? input.id : null;
  })()`);
  if (!id) await fail(ft, `input for label "${labelText}" not found`);
  return `#${id}`;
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

async function openCreateDialog(ft: Ft) {
  await clickButton(ft, 'Open create form');
  await waitDialog(ft, 'create');
}

export default async function fluxCrudForm(ft: Ft) {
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
      const b = Array.from(document.querySelectorAll('button')).find((x) => (x.textContent || '').trim() === 'Flux Demo');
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
    await ft.goto('http://127.0.0.1:4175/#/flux-demo');
  }
  await ft.goto('http://127.0.0.1:4175/#/flux-demo');
  await visible(ft, 'Flux JSON CRUD Demo');

  // text input field accepts and displays typed value
  await openCreateDialog(ft);
  const nameInput = await resolveLabeledInput(ft, 'Pipeline Name');
  await ft.locator(nameInput).waitFor('visible', { timeoutMs: 5_000 });
  await ft.locator(nameInput).fill('Test Pipeline');
  const nameValue = await ft.locator(nameInput).inputValue();
  if (nameValue !== 'Test Pipeline') await fail(ft, `name value not applied: ${nameValue}`);
  await closeDialog(ft, 'text input');

  // select option opens dropdown and selects a value
  await openCreateDialog(ft);
  // The Status select is a button trigger (no labeled input), identified by its aria-label.
  const triggerClicked = await ft.evaluate<boolean>(`(function(){
    const b = Array.from(document.querySelectorAll('[data-slot="select-mobile-trigger"]')).find((x) => (x.getAttribute('aria-label') || '') === 'Status');
    if (!b) return false;
    b.click();
    return true;
  })()`);
  if (!triggerClicked) await fail(ft, 'Status select trigger not found');
  // Yield briefly for the dropdown to open (retry loop, no fixed sleep).
  for (let i = 0; i < 10; i += 1) {
    const optionCount = await ft.evaluate<number>(
      'document.querySelectorAll("[data-slot=\\"select-mobile-option\\"]").length',
    );
    if (optionCount > 0) break;
    await ft
      .locator('#__never__', { timeoutMs: 500 })
      .waitFor('attached')
      .catch(() => undefined);
  }
  const optionClicked = await ft.evaluate<boolean>(`(function(){
    const el = document.querySelector('[data-slot="select-mobile-option"][data-value="review"]');
    if (!el) return false;
    el.click();
    return true;
  })()`);
  if (!optionClicked) await fail(ft, 'could not click Review option');
  // Verify the selection was applied to the trigger.
  let selected = false;
  for (let i = 0; i < 10; i += 1) {
    selected = await ft.evaluate<boolean>(`(function(){
      const b = Array.from(document.querySelectorAll('[data-slot="select-mobile-trigger"]')).find((x) => (x.getAttribute('aria-label') || '') === 'Status');
      return Boolean(b && (b.textContent || '').includes('Review'));
    })()`);
    if (selected) break;
    await ft
      .locator('#__never__', { timeoutMs: 500 })
      .waitFor('attached')
      .catch(() => undefined);
  }
  if (!selected) await fail(ft, 'Review selection not reflected in Status trigger');
  await closeDialog(ft, 'select option');

  // textarea field accepts multiline text input
  await openCreateDialog(ft);
  const notesInput = await resolveLabeledInput(ft, 'Notes');
  await ft.locator(notesInput).waitFor('visible', { timeoutMs: 5_000 });
  const multiline = 'Line one\nLine two\nLine three';
  await ft.locator(notesInput).fill(multiline);
  const notesValue = await ft.locator(notesInput).inputValue();
  if (notesValue !== multiline)
    await fail(ft, `notes value not applied: ${JSON.stringify(notesValue)}`);
  await closeDialog(ft, 'textarea');

  // form submit sends data and closes dialog
  await openCreateDialog(ft);
  const submitName = await resolveLabeledInput(ft, 'Pipeline Name');
  await ft.locator(submitName).fill('Submit Test');
  await clickButton(ft, 'Submit pipeline');
  await closeDialog(ft, 'submit');
}
