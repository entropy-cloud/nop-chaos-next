/**
 * Migrated from tests/e2e/i18n-persistence.spec.ts (Playwright).
 * en-US persists across sidebar interactions, Flux Demo navigation and logout.
 * The page.route menu mocks in the original are unnecessary: the default mock
 * menu already exposes Flux Demo with /data/flux-demo.json.
 *
 * Prereqs: apps/main/dist built and served on 127.0.0.1:4175.
 * Run: CHROME_PATH=... pnpm test:flux --spec tests/e2e/flux/i18n-persistence.flux-spec.ts
 */

interface FtLocator {
  waitFor(state?: 'attached' | 'visible' | 'hidden', opts?: { timeoutMs?: number }): Promise<void>;
  fill(value: string): Promise<void>;
}

interface Ft {
  addInitScript(source: string): Promise<void>;
  goto(url: string): Promise<void>;
  evaluate<T = unknown>(expression: string): Promise<T>;
  locator(selector: string, options?: { timeoutMs?: number }): FtLocator;
  test(name: string, fn: () => Promise<void> | void): Promise<void>;
}

const BASE = 'http://127.0.0.1:4175';

async function yieldTurn(ft: Ft): Promise<void> {
  await ft
    .locator('#__never__', { timeoutMs: 500 })
    .waitFor('attached')
    .catch(() => undefined);
}

async function bodyText(ft: Ft): Promise<string> {
  return ft.evaluate<string>('document.body.innerText.slice(0, 600)').catch(() => 'n/a');
}

async function mainText(ft: Ft): Promise<string> {
  return ft
    .evaluate<string>('(document.querySelector("main") || document.body).innerText.slice(0, 600)')
    .catch(() => 'n/a');
}

async function ensureLogin(ft: Ft) {
  await ft.goto(`${BASE}/#/auth/login`);
  let needsLogin = false;
  for (let i = 0; i < 40; i += 1) {
    needsLogin = await ft.evaluate<boolean>('Boolean(document.querySelector("#login-username"))');
    if (needsLogin) break;
    await yieldTurn(ft);
  }
  if (needsLogin) {
    await ft.locator('#login-username', { timeoutMs: 10_000 }).fill('nop');
    await ft.locator('#login-password', { timeoutMs: 10_000 }).fill('123');
    await ft.evaluate(
      `(function(){const b=document.querySelector('button[type=submit]');b&&b.click();})()`,
    );
    await ft.locator('#login-username', { timeoutMs: 15_000 }).waitFor('hidden');
  }
  await ft
    .locator('aside', { timeoutMs: 30_000 })
    .waitFor('visible')
    .catch(() => undefined);
}

async function clickButtonByText(ft: Ft, labels: string[], tag: string): Promise<void> {
  for (let i = 0; i < 60; i += 1) {
    const ok = await ft.evaluate<boolean>(`(function(){
      const wanted=${JSON.stringify(labels)};
      const b=Array.from(document.querySelectorAll('button')).find((x)=>wanted.includes((x.textContent||'').trim()));
      if(!b)return false;b.click();return true;
    })()`);
    if (ok) return;
    await yieldTurn(ft);
  }
  throw new Error(`button not found: ${labels.join('/')} (${tag}); main="${await mainText(ft)}"`);
}

async function clickTestId(ft: Ft, id: string) {
  const ok = await ft.evaluate<boolean>(
    `(function(){const e=document.querySelector('[data-testid="${id}"]');if(!e)return false;e.click();return true;})()`,
  );
  if (!ok) throw new Error(`element not found: ${id}; main="${await mainText(ft)}"`);
}

async function assertHash(ft: Ft, suffix: string, tag: string): Promise<void> {
  for (let i = 0; i < 40; i += 1) {
    const hash = await ft.evaluate<string>('window.location.hash');
    if (hash.endsWith(suffix)) return;
    await yieldTurn(ft);
  }
  throw new Error(`${tag}: hash="${await ft.evaluate<string>('window.location.hash')}"`);
}

async function logout(ft: Ft) {
  await clickTestId(ft, 'sidebar-user-menu-trigger');
  for (let i = 0; i < 30; i += 1) {
    const ok = await ft.evaluate<boolean>(
      'Boolean(document.querySelector("[data-testid=\\"sidebar-user-menu-logout\\"]"))',
    );
    if (ok) break;
    await yieldTurn(ft);
  }
  await clickTestId(ft, 'sidebar-user-menu-logout');
  await ft.locator('[role="alertdialog"]', { timeoutMs: 10_000 }).waitFor('visible');
  const confirmed = await ft.evaluate<boolean>(`(function(){
    const b=document.querySelector('[data-slot="alert-dialog-action"]');if(!b)return false;b.click();return true;
  })()`);
  if (!confirmed) throw new Error('confirm Log out button not found');
  await assertHash(ft, '/auth/login', 'logout');
}

async function assertTranslatedLoginPage(ft: Ft) {
  for (let i = 0; i < 60; i += 1) {
    const has = await ft.evaluate<boolean>(
      '(Boolean(document.querySelector("#login-username"))) && (/Username|用户名/.test(document.body.innerText))',
    );
    if (has) return;
    await yieldTurn(ft);
  }
  throw new Error(`login page not rendered; body="${await bodyText(ft)}"`);
}

async function assertNoRawKeys(ft: Ft, keys: string[]): Promise<void> {
  const text = await bodyText(ft);
  for (const key of keys) {
    if (text.includes(key)) throw new Error(`raw i18n key "${key}" rendered; body="${text}"`);
  }
}

export default async function i18nPersistence(ft: Ft) {
  await ft.addInitScript(`window.localStorage.setItem('nop-language:v1','en-US');`);

  await ft.test('english translations persist after sidebar interactions and logout', async () => {
    await ensureLogin(ft);
    await clickButtonByText(ft, ['Flow Editor', '流程编排'], 'open flow editor');
    // The sidebar submenu exposes Flow Library (or its Chinese translation).
    for (let i = 0; i < 60; i += 1) {
      const ok = await ft.evaluate<boolean>(
        '/Flow Library|流程列表/.test(document.body.innerText)',
      );
      if (ok) break;
      await yieldTurn(ft);
    }
    const asideText = await ft
      .evaluate<string>('(document.querySelector("aside") || document.body).innerText')
      .catch(() => '');
    if (!/Flow Library|流程列表/.test(asideText)) {
      throw new Error(`Flow Library missing in sidebar; aside="${asideText.slice(0, 400)}"`);
    }

    // Toggle sidebar collapse and expand via the chevron button.
    for (let i = 0; i < 2; i += 1) {
      const toggled = await ft.evaluate<boolean>(`(function(){
        const b=Array.from(document.querySelectorAll('button')).find((x)=>x.querySelector('svg.lucide-chevron-left, svg.lucide-chevron-right'));
        if(!b)return false;b.click();return true;
      })()`);
      if (!toggled) throw new Error('sidebar toggle button not found');
      await yieldTurn(ft);
    }
    // Ensure the sidebar is back before interacting with the user menu.
    for (let i = 0; i < 40; i += 1) {
      const ok = await ft.evaluate<boolean>(
        'Boolean(document.querySelector("[data-testid=\\"sidebar-user-menu-trigger\\"]"))',
      );
      if (ok) break;
      await yieldTurn(ft);
    }

    await logout(ft);
    await assertTranslatedLoginPage(ft);
    await assertNoRawKeys(ft, ['auth.login', 'auth.username', 'login.title']);
    const lang = await ft.evaluate<string>("window.localStorage.getItem('nop-language:v1')");
    if (lang !== 'en-US') throw new Error(`language not persisted: ${lang}`);
  });

  await ft.test(
    'english translations persist after visiting Flux Demo and logging out',
    async () => {
      await ensureLogin(ft);
      await clickButtonByText(ft, ['Flux Demo'], 'open flux demo');
      await assertHash(ft, '/flux-demo', 'flux demo');
      for (let i = 0; i < 60; i += 1) {
        if ((await mainText(ft)).includes('Current Flux schemaPath: /data/flux-demo.json')) break;
        await yieldTurn(ft);
      }
      const fluxMain = await mainText(ft);
      if (!fluxMain.includes('Current Flux schemaPath: /data/flux-demo.json')) {
        throw new Error(`flux demo schema path missing; main="${fluxMain.slice(0, 400)}"`);
      }

      await clickButtonByText(ft, ['Dashboard', '优选仪表盘', '仪表盘'], 'back to dashboard');
      await assertHash(ft, '/dashboard', 'dashboard');
      const asideText = await ft
        .evaluate<string>('(document.querySelector("aside") || document.body).innerText')
        .catch(() => '');
      if (!/Settings|系统设置/.test(asideText)) throw new Error('Settings missing in sidebar');
      if (asideText.includes('menu.dashboard') || asideText.includes('menu.settings')) {
        throw new Error(`raw i18n keys in sidebar: ${asideText.slice(0, 300)}`);
      }

      await logout(ft);
      await assertTranslatedLoginPage(ft);
      await assertNoRawKeys(ft, ['auth.login', 'auth.username', 'login.title']);
    },
  );
}
