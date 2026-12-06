/**
 * Migrated from tests/e2e/flux-nop-auth-user.spec.ts (Playwright).
 * flux real nop-entropy page: NopAuthUser main (PageProvider schema + mock data layer).
 *
 * NOTE: this page emits non-fatal `unknown-property` / `explicit-type` schema
 * diagnostics but renders; we assert rendered/behavioral semantics, not a
 * zero-diagnostic gate. No network interception.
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
}

const MENU_TITLE = 'Flux 实页:用户管理';
const ROW_SELECTOR = 'tbody tr[data-slot="table-row"]';

async function clickSidebar(ft: Ft, label: string): Promise<void> {
  for (let i = 0; i < 60; i += 1) {
    const ok = await ft.evaluate<boolean>(`(function(){
      const b = Array.from(document.querySelectorAll('button')).find((x) => (x.textContent || '').trim() === ${JSON.stringify(label)});
      if (!b) return false;
      b.click();
      return true;
    })()`);
    if (ok) return;
    await ft
      .locator('#__never__', { timeoutMs: 500 })
      .waitFor('attached')
      .catch(() => undefined);
  }
  throw new Error(`sidebar entry not found: ${label}`);
}

async function retryCount(
  ft: Ft,
  selector: string,
  target: number,
  timeoutMs = 15_000,
): Promise<number> {
  const start = Date.now();
  let n = 0;
  for (;;) {
    n = await ft.evaluate<number>(`document.querySelectorAll(${JSON.stringify(selector)}).length`);
    if (n === target || Date.now() - start > timeoutMs) return n;
    await ft
      .locator('#__never__', { timeoutMs: 250 })
      .waitFor('attached')
      .catch(() => undefined);
  }
}

export default async function fluxNopAuthUser(ft: Ft) {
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
  await clickSidebar(ft, MENU_TITLE);
  // wait until no longer preparing + rows rendered
  for (let i = 0; i < 40; i += 1) {
    const preparing = await ft.evaluate<boolean>(
      'document.body.innerText.includes("Schema is preparing")',
    );
    if (!preparing) break;
    await ft
      .locator('#__never__', { timeoutMs: 500 })
      .waitFor('attached')
      .catch(() => undefined);
  }
  await retryCount(ft, ROW_SELECTOR, 5);

  // --- renders real PageProvider schema as standard crud grid ---
  await ft.getByRole('button', { name: /新增/ }).waitFor('visible');
  await ft.getByRole('button', { name: /批量删除/ }).waitFor('visible');
  for (const header of ['用户名', '昵称', '所属部门', '性别', '电话', '用户类型', '用户状态']) {
    const found = await ft.evaluate<boolean>(
      `document.body.innerText.includes(${JSON.stringify(header)})`,
    );
    if (!found) throw new Error(`header missing: ${header}`);
  }
  const firstRow = await ft.evaluate<string>(
    `document.querySelector(${JSON.stringify(ROW_SELECTOR)})?.innerText || ''`,
  );
  for (const t of ['alice', '研发部', '男']) {
    if (!firstRow.includes(t))
      throw new Error(`first row missing "${t}": ${firstRow.slice(0, 200)}`);
  }
  const total = await ft.evaluate<boolean>('document.body.innerText.includes("共 5 条")');
  if (!total) throw new Error('expected 共 5 条');

  // --- query filter narrows grid via mock data layer ---
  const userNameInputId = await ft.evaluate<string | null>(`(function(){
    const l = Array.from(document.querySelectorAll('label')).find((x)=>(x.textContent||'').includes('用户名'));
    const i = l && (l.htmlFor ? document.getElementById(l.htmlFor) : l.querySelector('input'));
    return i ? i.id : null;
  })()`);
  if (userNameInputId) await ft.locator(`#${userNameInputId}`).fill('ali');
  await ft.evaluate(
    `(function(){const b=Array.from(document.querySelectorAll('button')).find((x)=>(x.textContent||'').trim()==='搜索');if(b)b.click();})()`,
  );
  const n1 = await retryCount(ft, ROW_SELECTOR, 1);
  if (n1 !== 1) throw new Error(`filter expected 1 row, got ${n1}`);
  const one = await ft.evaluate<boolean>('document.body.innerText.includes("共 1 条")');
  if (!one) throw new Error('expected 共 1 条 after filter');
  await ft.evaluate(
    `(function(){const b=Array.from(document.querySelectorAll('button')).find((x)=>(x.textContent||'').trim()==='重置');if(b)b.click();})()`,
  );
  const n5 = await retryCount(ft, ROW_SELECTOR, 5);
  if (n5 !== 5) throw new Error(`reset expected 5 rows, got ${n5}`);

  // --- view dialog loads row detail through mock data layer ---
  await ft.evaluate(
    `(function(){const row=document.querySelector(${JSON.stringify(ROW_SELECTOR)});const b=row&&Array.from(row.querySelectorAll('button')).find((x)=>(x.textContent||'').trim()==='查看');if(b)b.click();})()`,
  );
  const dialog = ft.locator('[data-slot="dialog-surface"]');
  await dialog.waitFor('visible', { timeoutMs: 5_000 });
  const dlgText = await ft.evaluate<string>(
    `(function(){const ds=Array.from(document.querySelectorAll('[data-slot="dialog-surface"]'));const d=ds.find((x)=>x.checkVisibility?x.checkVisibility():true)||ds[ds.length-1];return d?d.innerText:'';})()`,
  );
  for (const t of ['查看-用户', '基本信息', '扩展信息']) {
    if (!dlgText.includes(t))
      throw new Error(`view dialog missing "${t}": ${dlgText.slice(0, 200)}`);
  }
  await ft.evaluate(
    `(function(){const ds=Array.from(document.querySelectorAll('[data-slot="dialog-surface"]'));const d=ds.find((x)=>x.checkVisibility?x.checkVisibility():true)||ds[ds.length-1];const b=d&&Array.from(d.querySelectorAll('button')).find((x)=>(x.textContent||'').trim()==='取消');if(b)b.click();})()`,
  );
  await dialog.waitFor('hidden', { timeoutMs: 5_000 }).catch(() => undefined);
}
