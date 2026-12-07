/**
 * Migrated from tests/e2e/flux-schema-diagnostics.spec.ts (Playwright).
 * V0 diagnostics channel: flux compile-time schema diagnostic (e.g. button.text)
 * must be written to window.__fluxDebug (phase=diagnostic), not only console.
 * Compilation diagnostics require strict validation (__FLUX_STRICT_VALIDATION__).
 *
 * page.route replacement: fetch-wrapping injected via ft.addInitScript to stub
 * /data/flux-demo.json (flux-test has no Playwright-style route interception).
 *
 * Prereqs: apps/main/dist built and served on 127.0.0.1:4175.
 */

interface FtLocator {
  waitFor(state?: 'attached' | 'visible' | 'hidden', opts?: { timeoutMs?: number }): Promise<void>;
  fill(value: string): Promise<void>;
  click(): Promise<void>;
}

interface Ft {
  addInitScript(source: string): Promise<void>;
  goto(url: string): Promise<void>;
  evaluate<T = unknown>(expression: string): Promise<T>;
  locator(selector: string, options?: { timeoutMs?: number }): FtLocator;
  getByRole(role: string, options?: { name?: string | RegExp }): FtLocator;
}

interface Diagnostic {
  phase?: string;
  message?: string;
  severity?: string;
  source?: string;
}

/**
 * The probe injects `{ type: 'button', text: ... }`, which correctly triggers
 * `unknown-property` for renderer `button` field `text`. Flux-test's global
 * console-error gate would flag that *intentional* diagnostic; keep the filter
 * narrowly scoped to this one known message. `assertNoFluxSchemaDiagnostics`
 * (`gate(diags)`) still verifies the diagnostic WAS emitted + the clean case.
 */
export const ignoreConsoleErrors = (entry: { message: string }): boolean => {
  const m = entry.message;
  return (
    m.includes('[flux] schema error') &&
    m.includes('unknown-property') &&
    (m.includes('Unknown property "text" for renderer type "button"') ||
      (m.includes('Unknown property') && m.includes('text') && m.includes('button'))) &&
    (m.includes('/data/flux-demo.json') || m.includes('flux-demo.json'))
  );
};

function injectSchema(schema: unknown): string {
  return `(() => {
    window.__FLUX_STRICT_VALIDATION__ = true;
    window.__FLUX_DEBUG__ = true;
    const _f = window.fetch;
    window.fetch = function (url, init) {
      const u = String(url && url.url || url || '');
      if (u.includes('/data/flux-demo.json')) {
        return Promise.resolve(new Response(${JSON.stringify(JSON.stringify(schema))}, {
          status: 200, headers: { 'Content-Type': 'application/json' }
        }));
      }
      return _f.apply(this, arguments);
    };
  })();`;
}

async function loginAndOpen(ft: Ft) {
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
    await ft
      .locator('button', { timeoutMs: 15_000 })
      .waitFor('attached')
      .catch(() => undefined);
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
}

async function diagnostics(ft: Ft): Promise<Diagnostic[]> {
  return ft.evaluate<Diagnostic[]>(
    `(window.__fluxDebug || []).filter((e) => e.phase === 'diagnostic')`,
  );
}

// assertNoFluxSchemaDiagnostics equivalent: sources renderer/core, severities error/warning.
function gate(diags: Diagnostic[]): Diagnostic[] {
  return diags.filter(
    (e) =>
      ['renderer', 'core'].includes(e.source ?? '') &&
      ['error', 'warning'].includes(e.severity ?? ''),
  );
}

export default async function fluxSchemaDiagnostics(ft: Ft) {
  // --- deliberate button.text contract error ---
  await ft.addInitScript(
    injectSchema({
      type: 'page',
      title: 'Diagnostic Probe',
      body: [{ type: 'button', text: 'wrong-contract' }],
    }),
  );
  await loginAndOpen(ft);
  // ensure the flux page route is attempted even if shell button state differs
  await ft.goto('http://127.0.0.1:4175/#/flux-demo');

  let diags: Diagnostic[] = [];
  for (let i = 0; i < 40; i += 1) {
    diags = await diagnostics(ft);
    if (diags.length > 0) break;
    await ft
      .locator('#__never__', { timeoutMs: 500 })
      .waitFor('attached')
      .catch(() => undefined);
  }
  if (diags.length === 0) throw new Error('no compile diagnostic surfaced');
  if (!diags.some((e) => (e.message ?? '').includes('"text"'))) {
    throw new Error(`diagnostic missing "text": ${JSON.stringify(diags).slice(0, 300)}`);
  }
  const hits = gate(diags);
  if (hits.length === 0) throw new Error('[flux-diagnostics-gate] expected >=1 diagnostic, got 0');

  // --- clean schema passes zero-diagnostic gate and renders ---
  await ft.evaluate('window.__fluxDebug = []');
  // re-open with a fresh injected clean schema
  await ft.addInitScript(
    injectSchema({
      type: 'page',
      title: 'Clean Probe',
      body: [{ type: 'button', label: 'clean-probe-ok' }],
    }),
  );
  await ft.goto('http://127.0.0.1:4175/#/');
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
    .getByRole('button', { name: 'clean-probe-ok' })
    .waitFor('visible', { timeoutMs: 15_000 })
    .catch(() => undefined);
  const cleanDiags = await diagnostics(ft);
  const cleanHits = gate(cleanDiags);
  if (cleanHits.length !== 0)
    throw new Error(`[flux-diagnostics-gate] clean schema had ${cleanHits.length} diagnostics`);
}
