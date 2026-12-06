/**
 * Migrated from tests/e2e/flux-nop-auth-user.spec.ts (Playwright).
 * Real PageProvider flux page: NopAuthUser main CRUD grid, query filter, view dialog.
 * Data is supplied by the app-level mock layer (mockData.ts), no network interception.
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

const MENU_TITLE = 'Flux 实页:用户管理';
const ROW_SELECTOR = '[data-slot="table-body"] tr[data-slot="table-row"]';

async function fail(ft: Ft, message: string): Promise<never> {
  const main = await ft
    .evaluate<string>(
      '(document.querySelector("#main-content") || document.body).innerText.slice(0, 800)',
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

async function clickButton(ft: Ft, name: string) {
  const ok = await ft.evaluate<boolean>(`(function(){
    const b = Array.from(document.querySelectorAll('button')).find((x) => (x.textContent || '').trim() === ${JSON.stringify(name)});
    if (!b) return false;
    b.click();
    return true;
  })()`);
  if (!ok) await fail(ft, `button not found: ${name}`);
}

async function rowTexts(ft: Ft): Promise<string[]> {
  return ft.evaluate<string[]>(`(function(){
    return Array.from(document.querySelectorAll(${JSON.stringify(ROW_SELECTOR)})).map((r) => r.innerText || '');
  })()`);
}

export default async function fluxNopAuthUser(ft: Ft) {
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
      const b = Array.from(document.querySelectorAll('button')).find((x) => (x.textContent || '').trim() === ${JSON.stringify(MENU_TITLE)});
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
    await ft.goto('http://127.0.0.1:4175/#/flux-nop-auth-user');
  }
  await ft.goto('http://127.0.0.1:4175/#/flux-nop-auth-user');
  await ft.locator(ROW_SELECTOR).waitFor('visible', { timeoutMs: 15_000 });

  // renders the real PageProvider schema as a standard crud grid
  await clickButton(ft, '新增');
  await clickButton(ft, '批量删除');
  for (const header of ['用户名', '昵称', '所属部门', '性别', '电话', '用户类型', '用户状态']) {
    await visible(ft, header);
  }
  let rows = await rowTexts(ft);
  if (rows.length !== 5) await fail(ft, `expected 5 rows, got ${rows.length}`);
  const first = rows[0] || '';
  for (const value of ['alice', '研发部', '男']) {
    if (!first.includes(value))
      await fail(ft, `first row missing ${value}: ${first.slice(0, 200)}`);
  }
  const rowActions = await ft.evaluate<string[]>(`(function(){
    const row = document.querySelector(${JSON.stringify(ROW_SELECTOR)});
    return row ? Array.from(row.querySelectorAll('button')).map((b) => (b.textContent || '').trim()) : [];
  })()`);
  if (!rowActions.includes('查看'))
    await fail(ft, `first row missing 查看 action: ${JSON.stringify(rowActions)}`);
  if (!rowActions.includes('更多'))
    await fail(ft, `first row missing 更多 action: ${JSON.stringify(rowActions)}`);
  await visible(ft, '共 5 条');

  // query filter narrows the grid via the mock data layer
  const usernameInput = await ft.evaluate<string | null>(`(function(){
    const label = Array.from(document.querySelectorAll('label')).find((l) => (l.textContent || '').includes('用户名'));
    const input = label && (label.htmlFor ? document.getElementById(label.htmlFor) : label.querySelector('input'));
    return input ? (input.id ? '#' + input.id : null) : null;
  })()`);
  if (!usernameInput) await fail(ft, '用户名 query input not found');
  await ft.locator(usernameInput).fill('ali');
  await clickButton(ft, '搜索');
  for (let i = 0; i < 20; i += 1) {
    rows = await rowTexts(ft);
    if (rows.length === 1) break;
    await ft
      .locator('#__never__', { timeoutMs: 500 })
      .waitFor('attached')
      .catch(() => undefined);
  }
  if (rows.length !== 1) await fail(ft, `filtered row count expected 1, got ${rows.length}`);
  if (!(rows[0] || '').includes('alice')) await fail(ft, `filtered row missing alice: ${rows[0]}`);
  await visible(ft, '共 1 条');

  await clickButton(ft, '重置');
  for (let i = 0; i < 20; i += 1) {
    rows = await rowTexts(ft);
    if (rows.length === 5) break;
    await ft
      .locator('#__never__', { timeoutMs: 500 })
      .waitFor('attached')
      .catch(() => undefined);
  }
  if (rows.length !== 5) await fail(ft, `reset row count expected 5, got ${rows.length}`);

  // view dialog loads row detail through the mock data layer
  await ft.evaluate(`(function(){
    const row = document.querySelector(${JSON.stringify(ROW_SELECTOR)});
    const btn = row && Array.from(row.querySelectorAll('button')).find((b) => (b.textContent || '').trim() === '查看');
    if (btn) btn.click();
  })()`);
  try {
    await ft.locator('[data-slot="dialog-surface"]').waitFor('visible', { timeoutMs: 5_000 });
  } catch (error) {
    await fail(ft, 'view dialog not visible').catch((e) => {
      throw new Error(e.message, { cause: error });
    });
  }
  await visible(ft, '查看-用户');
  await visible(ft, '基本信息');
  await visible(ft, '扩展信息');
  await clickButton(ft, '取消');
  try {
    await ft.locator('[data-slot="dialog-surface"]').waitFor('hidden', { timeoutMs: 5_000 });
  } catch (error) {
    await fail(ft, 'view dialog did not close').catch((e) => {
      throw new Error(e.message, { cause: error });
    });
  }
}
