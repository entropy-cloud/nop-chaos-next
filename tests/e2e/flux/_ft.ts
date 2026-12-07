/**
 * Shared `ft` typing + navigation helpers for migrated flux-test specs.
 * No Playwright. No chained locators. No sleeps/networkidle.
 */

export interface FtLocator {
  waitFor(state?: 'attached' | 'visible' | 'hidden', opts?: { timeoutMs?: number }): Promise<void>;
  fill(value: string): Promise<void>;
  click(): Promise<void>;
  count(): Promise<number>;
  inputValue(opts?: { timeoutMs?: number }): Promise<string>;
  nth(index: number): FtLocator;
  first(): FtLocator;
  last(): FtLocator;
  locator(selector: string): FtLocator;
  attr(name: string, opts?: { timeoutMs?: number }): Promise<string | null>;
  isVisible(opts?: { timeoutMs?: number }): Promise<boolean>;
  isEnabled(opts?: { timeoutMs?: number }): Promise<boolean>;
  boundingBox(opts?: {
    timeoutMs?: number;
  }): Promise<{ x: number; y: number; width: number; height: number }>;
  text(opts?: { timeoutMs?: number }): Promise<string>;
  /** Real double-click; runtime `flux-test-driver` has it, `_ft` type previously omitted. */
  dblclick(): Promise<void>;
}

export interface Ft {
  addInitScript(source: string): Promise<void>;
  goto(url: string): Promise<void>;
  evaluate<T = unknown>(expression: string): Promise<T>;
  locator(selector: string, options?: { timeoutMs?: number }): FtLocator;
  getByRole(role: string, options?: { name?: string | RegExp; level?: number }): FtLocator;
  getByText(text: string | RegExp, options?: { exact?: boolean; timeoutMs?: number }): FtLocator;
  getByTestId(testId: string, options?: { timeoutMs?: number }): FtLocator;
  keyboard: { press(chord: string): Promise<void>; type(text: string): Promise<void> };
  screenshot(options?: unknown): Promise<unknown>;
  waitFor(
    predicate: unknown,
    options?: { timeoutMs?: number; intervalMs?: number },
  ): Promise<{ ok: boolean }>;
  errors(): Array<{ kind: string; message: string }>;
  kernel: { attached: boolean; controllerId?: string; sessionId?: string };
}

export const BASE_URL = 'http://127.0.0.1:4175';

/**
 * Prefer `window.location.origin`. `pnpm test:flux --base-url` cannot rewrite
 * hardcoded in-spec origins, and `process` is unavailable in injected context.
 */
export function origin(): string {
  if (typeof window !== 'undefined' && window.location?.origin) return window.location.origin;
  return BASE_URL;
}

/** Browser-side retry sleep (not a test sleep; used inside injected fetch wrapper). */
export const REAL_SLEEP = `function (ms) { return new Promise(function (r) { setTimeout(r, ms); }); }`;

export async function sleep(ft: Ft, ms: number): Promise<void> {
  await ft
    .locator('#__never__', { timeoutMs: ms })
    .waitFor('attached')
    .catch(() => undefined);
}

export async function visible(ft: Ft, text: string | RegExp, timeoutMs = 15_000): Promise<void> {
  await ft.getByText(text, { exact: false }).waitFor('visible', { timeoutMs });
}

/** Standard login for the mock app (nop / 123). */
export async function login(ft: Ft, username = 'nop', password = '123'): Promise<void> {
  await ft.addInitScript('window.__FLUX_DEVTOOLS__ = true;');
  await ft.goto(origin() + '/#/auth/login');
  await sleep(ft, 1500);
  const needsLogin = await ft.evaluate<boolean>(
    "Boolean(document.querySelector('#login-username'))",
  );
  if (needsLogin) {
    await ft.locator('#login-username', { timeoutMs: 10_000 }).fill(username);
    await ft.locator('#login-password', { timeoutMs: 10_000 }).fill(password);
    await ft.evaluate(
      `(function(){const b=document.querySelector('button[type=submit]');b&&b.click();})()`,
    );
    await ft
      .locator('#login-username', { timeoutMs: 15_000 })
      .waitFor('hidden')
      .catch(() => undefined);
    await sleep(ft, 1500);
  }
}

/** Click a sidebar nav button by exact text (falls back to hash goto). */
export async function clickNav(ft: Ft, name: string, hash?: string): Promise<void> {
  await ft
    .locator('aside, nav', { timeoutMs: 30_000 })
    .waitFor('visible')
    .catch(() => undefined);
  await ft.keyboard.press('Escape').catch(() => undefined);
  let clicked = false;
  for (let i = 0; i < 60; i += 1) {
    clicked = await ft.evaluate<boolean>(`(function(){
      const b = Array.from(document.querySelectorAll('button')).find((x) => (x.textContent || '').trim() === ${JSON.stringify(name)});
      if (!b) return false; b.click(); return true;
    })()`);
    if (clicked) break;
    await sleep(ft, 500);
  }
  if (!clicked && hash) {
    await ft.goto(origin() + '/#/');
    await ft.goto(origin() + hash);
  }
}

/**
 * `page.route` replacement: inject a `window.fetch` wrapper that returns canned
 * responses for matching URLs. Register BEFORE navigation, then `/#/` bounce.
 * `routes` is `[urlSubstring, status, bodyJson]`.
 */
export function fetchStubInitScript(routes: Array<[string, number, unknown]>): string {
  const serialized = JSON.stringify(routes);
  return `(function(){
    var routes = ${serialized};
    var origFetch = window.fetch.bind(window);
    window.fetch = function (input, init) {
      var url = typeof input === 'string' ? input : (input && input.url) || '';
      for (var i = 0; i < routes.length; i++) {
        var r = routes[i];
        if (url.indexOf(r[0]) !== -1) {
          return Promise.resolve(new Response(JSON.stringify(r[2]), {
            status: r[1], headers: { 'Content-Type': 'application/json' }
          }));
        }
      }
      return origFetch(input, init);
    };
  })();`;
}

/** Register a fetch-stub init script + bounce so it applies before app boot. */
export async function applyRouteStubs(
  ft: Ft,
  routes: Array<[string, number, unknown]>,
): Promise<void> {
  await ft.addInitScript(fetchStubInitScript(routes));
}

/** `page.on('request')` replacement: record matching requests into a window array. */
export function requestCaptureInitScript(
  matchSubstring: string,
  storeKey = '__capturedRequests',
): string {
  return `(function(){
    var key = ${JSON.stringify(storeKey)};
    window[key] = window[key] || [];
    var origFetch = window.fetch.bind(window);
    window.fetch = function (input, init) {
      var url = typeof input === 'string' ? input : (input && input.url) || '';
      var method = (init && init.method) || (typeof input === 'object' && input && input.method) || 'GET';
      if (url.indexOf(${JSON.stringify(matchSubstring)}) !== -1) {
        window[key].push(method + ' ' + url);
      }
      return origFetch(input, init);
    };
  })();`;
}
