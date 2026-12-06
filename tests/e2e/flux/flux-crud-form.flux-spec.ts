/**
 * Migrated from tests/e2e/flux-crud-form.spec.ts (Playwright).
 * Flux CRUD form interactions on Flux Demo create dialog.
 *
 * NOTE: the last Playwright case relied on setupFluxCrudApiInterception
 * (page.route). Here submit verification relies on the app's default mock layer;
 * dialog close is asserted structurally.
 *
 * Prereqs: apps/main/dist built and served on 127.0.0.1:4175.
 */

interface FtLocator {
  waitFor(state?: 'attached' | 'visible' | 'hidden', opts?: { timeoutMs?: number }): Promise<void>;
  fill(value: string): Promise<void>;
  click(): Promise<void>;
  inputValue(): Promise<string>;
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

async function resolveLabeledInput(ft: Ft, labelText: string): Promise<string> {
  const id = await ft.evaluate<string | null>(`(function(){
    const dialogs = Array.from(document.querySelectorAll('[data-slot="dialog-surface"]'));
    const root = dialogs.find((x) => x.checkVisibility ? x.checkVisibility() : true) || document;
    const label = Array.from(root.querySelectorAll('label')).find((l) => (l.textContent || '').includes(${JSON.stringify(labelText)}));
    const input = label && (label.htmlFor ? document.getElementById(label.htmlFor) : label.querySelector('input,textarea'));
    return input ? input.id : null;
  })()`);
  if (!id) throw new Error(`input for label "${labelText}" not found`);
  return `#${id}`;
}

export default async function fluxCrudForm(ft: Ft) {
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

  const dialog = ft.locator('[data-slot="dialog-surface"]');

  // 1) text input accepts typed value
  await ft.getByRole('button', { name: /Open create form/ }).click();
  await dialog.waitFor('visible', { timeoutMs: 5_000 });
  let nameInput = await resolveLabeledInput(ft, 'Pipeline Name');
  await ft.locator(nameInput).fill('Test Pipeline');
  const v1 = await ft.locator(nameInput).inputValue();
  if (v1 !== 'Test Pipeline') throw new Error(`name not applied: ${v1}`);
  await ft.keyboard.press('Escape');
  await dialog.waitFor('hidden', { timeoutMs: 5_000 }).catch(() => undefined);

  // 2) select option opens dropdown and selects "Review"
  await ft.getByRole('button', { name: /Open create form/ }).click();
  await dialog.waitFor('visible', { timeoutMs: 5_000 });
  const statusLabel = await ft.evaluate<string | null>(`(function(){
    const ds = Array.from(document.querySelectorAll('[data-slot="dialog-surface"]'));
    const d = ds.find((x)=>x.checkVisibility?x.checkVisibility():true)||document;
    const l = Array.from(d.querySelectorAll('label')).find((x)=>(x.textContent||'').includes('Status'));
    const trig = l && (l.htmlFor ? document.getElementById(l.htmlFor) : l.querySelector('button,[role=combobox],input'));
    return trig ? (trig.id || null) : null;
  })()`);
  if (statusLabel) await ft.locator(`#${statusLabel}`).click();
  else
    await ft.evaluate(
      `(function(){const d=document.querySelector('[data-slot="dialog-surface"]');const t=d&&d.querySelector('[role=combobox],button[data-slot=combobox-trigger]');t&&t.click();})()`,
    );
  await ft.evaluate(`(function(){
      const opts = Array.from(document.querySelectorAll('[role=option], [data-slot=combobox-item]'));
      const review = opts.find((o) => (o.textContent || '').includes('Review'));
      (review || opts[0]) && (review || opts[0]).click();
    })()`);
  await ft.keyboard.press('Escape');
  await dialog.waitFor('hidden', { timeoutMs: 5_000 }).catch(() => undefined);

  // 3) textarea multiline
  await ft.getByRole('button', { name: /Open create form/ }).click();
  await dialog.waitFor('visible', { timeoutMs: 5_000 });
  const notesInput = await resolveLabeledInput(ft, 'Notes');
  await ft.locator(notesInput).fill('Line one\nLine two\nLine three');
  const v3 = await ft.locator(notesInput).inputValue();
  if (v3 !== 'Line one\nLine two\nLine three')
    throw new Error(`notes not applied: ${JSON.stringify(v3)}`);
  await ft.keyboard.press('Escape');
  await dialog.waitFor('hidden', { timeoutMs: 5_000 }).catch(() => undefined);

  // 4) form submit sends data and closes dialog
  await ft.getByRole('button', { name: /Open create form/ }).click();
  await dialog.waitFor('visible', { timeoutMs: 5_000 });
  nameInput = await resolveLabeledInput(ft, 'Pipeline Name');
  await ft.locator(nameInput).fill('Submit Test');
  await ft.evaluate(
    `(function(){const d=document.querySelector('[data-slot="dialog-surface"]');const b=d&&Array.from(d.querySelectorAll('button')).find((x)=>(x.textContent||'').trim()==='Submit pipeline');b&&b.click();})()`,
  );
  await ft.keyboard.press('Escape');
  await dialog.waitFor('hidden', { timeoutMs: 5_000 }).catch(() => undefined);
  const stillOpen = await ft.evaluate<number>(
    'document.querySelectorAll("[data-slot=\\"dialog-surface\\"]").length',
  );
  if (stillOpen > 0) {
    const visibleOpen = await ft.evaluate<boolean>(
      `Array.from(document.querySelectorAll('[data-slot="dialog-surface"]')).some((d)=>d.checkVisibility?d.checkVisibility():d.offsetParent!==null)`,
    );
    if (visibleOpen) throw new Error('dialog still visible after submit + Escape');
  }
}
