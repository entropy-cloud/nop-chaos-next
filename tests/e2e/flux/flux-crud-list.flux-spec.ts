/**
 * Migrated from tests/e2e/flux-crud-list.spec.ts (Playwright).
 * Flux Demo CRUD list: rows, inline data, headers, row actions, dialogs, query form.
 *
 * Prereqs: `pnpm build && pnpm packaging:flux`, serve apps/main/dist on 127.0.0.1:4175.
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

async function visible(ft: Ft, text: string | RegExp) {
  await ft.getByText(text, { exact: false }).waitFor('visible', { timeoutMs: 15_000 });
}

async function resolveLabeledInput(ft: Ft, labelText: string): Promise<string> {
  const id = await ft.evaluate<string | null>(`(function(){
    const label = Array.from(document.querySelectorAll('label')).find((l) => (l.textContent || '').includes(${JSON.stringify(labelText)}));
    const input = label && (label.htmlFor ? document.getElementById(label.htmlFor) : label.querySelector('input,textarea'));
    return input ? input.id : null;
  })()`);
  if (!id) throw new Error(`input for label "${labelText}" not found`);
  return `#${id}`;
}

async function activeDialogText(ft: Ft): Promise<string> {
  return ft.evaluate<string>(`(function(){
    const dialogs = Array.from(document.querySelectorAll('[data-slot="dialog-surface"]'));
    const d = dialogs.find((x) => (x.checkVisibility ? x.checkVisibility() : x.offsetParent !== null)) || dialogs[dialogs.length - 1];
    return d ? d.innerText : '';
  })()`);
}

async function waitDialog(ft: Ft, tag: string) {
  try {
    await ft.locator('[data-slot="dialog-surface"]').waitFor('visible', { timeoutMs: 5_000 });
  } catch (error) {
    const main = await ft
      .evaluate<string>(
        '(document.querySelector("#main-content") || document.body).innerText.slice(0, 300)',
      )
      .catch(() => 'n/a');
    throw new Error(`dialog not visible after ${tag}; main="${main}"`, { cause: error });
  }
}

async function closeActiveDialog(ft: Ft) {
  await ft.keyboard.press('Escape');
  await ft
    .locator('[data-slot="dialog-surface"]')
    .waitFor('hidden', { timeoutMs: 5_000 })
    .catch(() => undefined);
}

export default async function fluxCrudList(ft: Ft) {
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

  // Rows / inline data / headers.
  const rows = ft.locator('tbody tr[data-slot="table-row"]');
  await rows.waitFor('visible');
  const rowCount = await rows.count();
  if (rowCount !== 3) throw new Error(`expected 3 rows, got ${rowCount}`);
  for (const text of ['Alice', 'Bob', 'Carol', 'Iris Chen', 'Name', 'Owner', 'Status', 'Channel']) {
    await visible(ft, text);
  }

  const missing = await ft.evaluate<number>(`(function(){
    const rows = Array.from(document.querySelectorAll('tbody tr[data-slot="table-row"]'));
    return rows.filter((r) => {
      const labels = Array.from(r.querySelectorAll('button')).map((b) => (b.textContent || '').trim());
      return !labels.includes('Inspect') || !labels.includes('Edit Form');
    }).length;
  })()`);
  if (missing !== 0) throw new Error(`${missing} row(s) missing Inspect/Edit Form`);

  // Toolbar add → dialog.
  await ft.getByRole('button', { name: /Open create form/ }).click();
  await waitDialog(ft, 'create');
  await visible(ft, 'Create Flux pipeline');
  await closeActiveDialog(ft);

  // First row Inspect → detail dialog.
  await ft.evaluate(`(function(){
    const row = document.querySelector('tbody tr[data-slot="table-row"]');
    const btn = row && Array.from(row.querySelectorAll('button')).find((b) => (b.textContent || '').trim() === 'Inspect');
    if (btn) btn.click();
  })()`);
  await waitDialog(ft, 'inspect');
  await visible(ft, 'Record details');
  const detailText = await activeDialogText(ft);
  if (!detailText.includes('User: Alice')) {
    throw new Error(`detail dialog missing "User: Alice": ${detailText.slice(0, 300)}`);
  }
  await closeActiveDialog(ft);

  // First row Edit Form → pre-filled form.
  await ft.evaluate(`(function(){
    const row = document.querySelector('tbody tr[data-slot="table-row"]');
    const btn = row && Array.from(row.querySelectorAll('button')).find((b) => (b.textContent || '').trim() === 'Edit Form');
    if (btn) btn.click();
  })()`);
  await waitDialog(ft, 'edit');
  await visible(ft, 'Edit Flux pipeline');
  const pipelineInput = await resolveLabeledInput(ft, 'Pipeline Name');
  const pipelineValue = await ft.locator(pipelineInput).inputValue();
  if (!pipelineValue) throw new Error('Pipeline Name input is empty after edit prefill');
  await closeActiveDialog(ft);

  // Query form keyword input.
  const keywordInput = await resolveLabeledInput(ft, 'Keyword');
  await ft.locator(keywordInput).fill('Alice');
  const keywordValue = await ft.locator(keywordInput).inputValue();
  if (keywordValue !== 'Alice') throw new Error(`keyword not applied: ${keywordValue}`);
}
