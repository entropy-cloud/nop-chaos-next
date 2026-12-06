/**
 * Migrated from tests/e2e/flux-crud-flow.spec.ts (Playwright).
 * Flux CRUD full flow: create + edit dialogs, fill, submit, close.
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
      throw new Error(`${e.message}`, { cause: error });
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
    const input = label && (label.htmlFor ? document.getElementById(label.htmlFor) : label.querySelector('input,textarea'));
    return input ? input.id : null;
  })()`);
  if (!id) await fail(ft, `input for label "${labelText}" not found`);
  return `#${id}`;
}

async function loginAndNavigate(ft: Ft): Promise<void> {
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
  await visible(ft, 'Flux JSON CRUD Demo');
}

async function clickButtonEverywhere(ft: Ft, name: string): Promise<boolean> {
  const ok = await ft.evaluate<boolean>(`(function(){
    const b = Array.from(document.querySelectorAll('button')).find((x) => (x.textContent || '').trim() === ${JSON.stringify(name)});
    if (!b) return false;
    b.click();
    return true;
  })()`);
  if (!ok) await fail(ft, `button not found: ${name}`);
  return ok;
}

export default async function fluxCrudFlow(ft: Ft) {
  await loginAndNavigate(ft);

  // --- create flow: open dialog → fill → submit → close ---
  await clickButtonEverywhere(ft, 'Open create form');
  await waitDialog(ft, 'create');
  await visible(ft, 'Create Flux pipeline');

  const nameInput = await resolveLabeledInput(ft, 'Pipeline Name');
  await ft.locator(nameInput).fill('Flow Test Pipeline');
  const nameValue = await ft.locator(nameInput).inputValue();
  if (nameValue !== 'Flow Test Pipeline') await fail(ft, `create name not applied: ${nameValue}`);

  const notesInput = await resolveLabeledInput(ft, 'Notes');
  await ft.locator(notesInput).fill('Created during flow test');
  const notesValue = await ft.locator(notesInput).inputValue();
  if (notesValue !== 'Created during flow test')
    await fail(ft, `create notes not applied: ${notesValue}`);

  await clickButtonEverywhere(ft, 'Submit pipeline');
  await closeDialog(ft, 'create submit');

  // --- edit flow: first row Edit Form → modify → submit → close ---
  await ft.evaluate(`(function(){
    const row = document.querySelector('tbody tr[data-slot="table-row"]');
    const btn = row && Array.from(row.querySelectorAll('button')).find((b) => (b.textContent || '').trim() === 'Edit Form');
    if (btn) btn.click();
  })()`);
  await waitDialog(ft, 'edit');
  await visible(ft, 'Edit Flux pipeline');

  const editName = await resolveLabeledInput(ft, 'Pipeline Name');
  await ft.locator(editName).fill('Edited Pipeline Name');
  const editNameValue = await ft.locator(editName).inputValue();
  if (editNameValue !== 'Edited Pipeline Name')
    await fail(ft, `edit name not applied: ${editNameValue}`);

  const editNotes = await resolveLabeledInput(ft, 'Notes');
  await ft.locator(editNotes).fill('Updated notes during edit flow');
  const editNotesValue = await ft.locator(editNotes).inputValue();
  if (editNotesValue !== 'Updated notes during edit flow')
    await fail(ft, `edit notes not applied: ${editNotesValue}`);

  await clickButtonEverywhere(ft, 'Save Changes');
  await closeDialog(ft, 'edit submit');
}
