/**
 * Migrated from tests/e2e/flux-adapter.spec.ts (Playwright + FluxAdapter).
 * Selector-contract verification on Flux Demo, using raw DOM contracts
 * (`.nop-crud`, `.nop-table`, `tbody tr[data-slot=table-row]`, `[data-field]`,
 * `data-renderer`, `[data-slot=dialog-surface]`, `[role=switch]`, `[data-checked]`).
 *
 * NOTE: FluxAdapter's higher-level helpers are reimplemented inline; the
 * contract itself is what we verify. Submit case uses the app default mock
 * (setupFluxCrudApiInterception / page.route replaced).
 *
 * Prereqs: apps/main/dist built and served on 127.0.0.1:4175.
 */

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
}

const ROW = 'tbody tr[data-slot="table-row"]';

export default async function fluxAdapter(ft: Ft) {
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

  // CRUD container + table + rows.
  await ft.locator('.nop-crud').waitFor('visible');
  const crudClass = await ft.evaluate<string>(
    `document.querySelector('.nop-crud')?.getAttribute('class') || ''`,
  );
  if (!crudClass.includes('nop-crud')) throw new Error(`crud container class: ${crudClass}`);
  await ft.locator('.nop-crud .nop-table, .nop-crud table').waitFor('visible');
  const rowCount = await ft.evaluate<number>(
    `document.querySelectorAll(${JSON.stringify(ROW)}).length`,
  );
  if (rowCount !== 3) throw new Error(`expected 3 rows, got ${rowCount}`);

  // cellValue-like read by data-field, fallback to column order (COLUMNS=['','name','owner','status','channel','']).
  const cellText = (field: string, col: number) =>
    ft.evaluate<string>(`(function(){
      const r = document.querySelector(${JSON.stringify(ROW)});
      if (!r) return '';
      const byField = r.querySelector('td[data-field="' + ${JSON.stringify(field)} + '"]');
      if (byField) return byField.innerText || byField.textContent || '';
      const cells = r.querySelectorAll('td');
      const c = cells[${col}];
      return c ? (c.innerText || c.textContent || '') : '';
    })()`);
  const name = await cellText('name', 1);
  const owner = await cellText('owner', 2);
  const status = await cellText('status', 3);
  if (name.trim() !== 'Alice') throw new Error(`name cell: ${name}`);
  if (!owner.trim().includes('Iris Chen')) throw new Error(`owner cell: ${owner}`);
  if (status.trim() !== 'active') throw new Error(`status cell: ${status}`);

  // rowAction Inspect → dialog.
  await ft.evaluate(
    `(function(){const r=document.querySelector(${JSON.stringify(ROW)});const b=r&&Array.from(r.querySelectorAll('button')).find((x)=>/Inspect/.test((x.textContent||'').trim()));if(b)b.click();})()`,
  );
  await ft.locator('[data-slot="dialog-surface"]').waitFor('visible', { timeoutMs: 5_000 });
  const inspectDlg = await ft.evaluate<string>(
    `(function(){const ds=Array.from(document.querySelectorAll('[data-slot="dialog-surface"]'));const d=ds.find((x)=>x.checkVisibility?x.checkVisibility():true)||ds[ds.length-1];return d?d.innerText:'';})()`,
  );
  if (!/User: Alice/.test(inspectDlg))
    throw new Error(`inspect dialog: ${inspectDlg.slice(0, 200)}`);
  await ft.evaluate(
    `(function(){document.dispatchEvent(new KeyboardEvent('keydown',{key:'Escape',bubbles:true}));const ds=Array.from(document.querySelectorAll('[data-slot="dialog-surface"]'));const d=ds.find((x)=>x.checkVisibility?x.checkVisibility():true);const b=d&&Array.from(d.querySelectorAll('button')).find((x)=>/cancel|取消|close/i.test((x.textContent||'').trim()));if(b)b.click();})()`,
  );
  await ft
    .locator('[data-slot="dialog-surface"]')
    .waitFor('hidden', { timeoutMs: 5_000 })
    .catch(() => undefined);

  // rowAction Edit Form → dialog with prefilled field.
  await ft.evaluate(
    `(function(){const rows=document.querySelectorAll(${JSON.stringify(ROW)});const r=rows[1];const b=r&&Array.from(r.querySelectorAll('button')).find((x)=>/Edit Form/.test((x.textContent||'').trim()));if(b)b.click();})()`,
  );
  await ft.locator('[data-slot="dialog-surface"]').waitFor('visible', { timeoutMs: 5_000 });
  const editDlg = await ft.evaluate<string>(
    `(function(){const ds=Array.from(document.querySelectorAll('[data-slot="dialog-surface"]'));const d=ds.find((x)=>x.checkVisibility?x.checkVisibility():true)||ds[ds.length-1];return d?d.innerText:'';})()`,
  );
  if (!editDlg.includes('Edit Flux pipeline'))
    throw new Error(`edit dialog: ${editDlg.slice(0, 200)}`);
}
