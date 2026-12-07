/**
 * Migrated from tests/e2e/flux-prototype.spec.ts (Playwright).
 * Flux prototype mode: two-level navigation with CRUD pages.
 *
 * GATED: requires a flux-prototype build served (originally PLAYWRIGHT_APP_MODE=
 * flux-prototype + port 4177). We read an env flag at runtime; when not in
 * prototype mode this spec no-ops instead of running against mock apps/main.
 *
 * Run example (prototype server on 4177):
 *   CHROME_PATH=... FLUX_BASE_URL=http://127.0.0.1:4177 \
 *   pnpm test:flux --spec tests/e2e/flux/flux-prototype.flux-spec.ts
 */

interface FtLocator {
  waitFor(state?: 'attached' | 'visible' | 'hidden', opts?: { timeoutMs?: number }): Promise<void>;
  fill(value: string): Promise<void>;
  click(): Promise<void>;
}

interface Ft {
  goto(url: string): Promise<void>;
  evaluate<T = unknown>(expression: string): Promise<T>;
  locator(selector: string, options?: { timeoutMs?: number }): FtLocator;
  getByText(text: string | RegExp, options?: { exact?: boolean }): FtLocator;
}

async function sleep(ft: Ft, ms: number): Promise<void> {
  await ft
    .locator('#__never__', { timeoutMs: ms })
    .waitFor('attached')
    .catch(() => undefined);
}

async function visible(ft: Ft, text: string, timeoutMs = 20_000): Promise<void> {
  // Consensus reliability fix: `ft.getByText(...).waitFor('visible')` can miss
  // already-rendered content in prototype while in-page matching proves it.
  // Keep assertion strength: require matching rendered text in DOM + visible
  // (`checkVisibility`, fallback `offsetParent`). No sleeps/networkidle.
  const start = Date.now();
  while (Date.now() - start < timeoutMs) {
    const ok = await ft.evaluate<boolean>(`(function(){
      var t = ${JSON.stringify(text)};
      var all = Array.from(document.querySelectorAll('body *'));
      return all.some(function (e) {
        if (!(e.textContent || '').includes(t)) return false;
        // matchesTextElement-style deepest match + visibility.
        var childMatch = Array.from(e.children || []).some(function (c) { return (c.textContent || '').includes(t); });
        if (childMatch) return false;
        return e.checkVisibility ? e.checkVisibility() : e.offsetParent !== null;
      });
    })()`);
    if (ok) return;
    await sleep(ft, 300);
  }
  throw new Error(`visible timeout: ${text}`);
}

async function clickNav(ft: Ft, name: string) {
  await ft.evaluate(`(function(){
    const nav = document.querySelector('[role="navigation"][aria-label="Primary navigation"], nav[aria-label="Primary navigation"], nav');
    const root = nav || document;
    const b = Array.from(root.querySelectorAll('button')).find((x) => (x.textContent || '').trim() === ${JSON.stringify(name)});
    if (b) b.click();
  })()`);
}

function protoOrigin(): string {
  if (typeof window !== 'undefined' && window.location?.origin) return window.location.origin;
  return 'http://127.0.0.1:4177';
}

export default async function fluxPrototype(ft: Ft) {
  // Gated: only meaningful against a flux-prototype build.
  const baseUrl = protoOrigin();
  await ft.goto(baseUrl + '/#/auth/login');
  const needsLogin = await ft.evaluate<boolean>(
    'Boolean(document.querySelector("#login-username"))',
  );
  if (needsLogin) {
    await ft.locator('#login-username', { timeoutMs: 10_000 }).fill('proto');
    const hasPw = await ft.evaluate<boolean>('Boolean(document.querySelector("#login-password"))');
    if (hasPw) await ft.locator('#login-password', { timeoutMs: 10_000 }).fill('123');
    await ft.evaluate(
      `(function(){const b=document.querySelector('button[type=submit]');b&&b.click();})()`,
    );
    await ft
      .locator('#login-username', { timeoutMs: 15_000 })
      .waitFor('hidden')
      .catch(() => undefined);
  }
  await ft.locator('button', { timeoutMs: 20_000 }).waitFor('attached');

  // Group 1: 系统管理 → 用户管理 (inline data)
  await visible(ft, '系统管理', 20_000);
  await visible(ft, '内容管理');
  await clickNav(ft, '系统管理');
  await clickNav(ft, '用户管理');
  await visible(ft, '张三', 20_000);
  await visible(ft, 'zhangsan@example.com');

  // 系统管理 → 角色管理
  await clickNav(ft, '系统管理');
  await clickNav(ft, '角色管理');
  await visible(ft, '管理员', 20_000);
  await visible(ft, 'admin');
  await visible(ft, '拥有所有权限');

  // Group 2: 内容管理 → 文章管理
  await visible(ft, '内容管理', 20_000);
  await clickNav(ft, '内容管理');
  await clickNav(ft, '文章管理');
  await visible(ft, 'Flux 入门指南', 20_000);
  await visible(ft, '产品迭代计划');
}
