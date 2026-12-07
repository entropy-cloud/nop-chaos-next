/**
 * Migrated from tests/e2e/extension-dev-tooling.spec.ts (Playwright).
 * Built host + `dev-in-host` injected cross-origin extension; browser talks to
 * proxy 4176; no host source. Original `page.on`, Playwright `expect.poll`,
 * `page.request`, `page.evaluate`, `page.goto`, `test.describe`, `process`
 * not required. Converted separate `flux-test --base-url http://127.0.0.1:4176`.
 * Infra (`scripts/e2e-extension-dev-servers.sh`; or `nop-extension-dev serve`
 * 4180 + `nop-extension-dev dev-in-host` 4176; `__NOP_EXTENSIONS__` injection;
 * `__NOP_HOST_API_VERSION__`; `__NOP_SHARED__`; `@nop-chaos/flux`; extension
 * `example-extension-demo`; asset `/assets/index.js`; `extension.json` on 4180).
 * **Enabled branch not independently verified in-repo;** infra readiness +
 * scratch checks verified. No chained locators; no `waitForTimeout`; no
 * `networkidle`. Original `test.skip` not carried (separate invocation).
 */
import { origin, sleep, type Ft } from './_ft';

async function waitCond(
  ft: Ft,
  expr: string,
  timeoutMs = 10_000,
  label = 'condition',
): Promise<void> {
  const start = Date.now();
  while (Date.now() - start < timeoutMs) {
    if (await ft.evaluate<boolean>(expr)) return;
    await sleep(ft, 300);
  }
  throw new Error(`waitCond timeout: ${label}`);
}

async function assertText(ft: Ft, text: string): Promise<void> {
  await waitCond(
    ft,
    `(function(){ return (document.body.innerText || '').includes(${JSON.stringify(text)}); })()`,
    10_000,
    `text ${text}`,
  );
}

export default async function extensionDevTooling(ft: Ft) {
  // ---- original test 1 ----
  await ft.addInitScript('window.__FLUX_DEVTOOLS__ = true;');
  await ft.goto(origin()); // proxy `http://127.0.0.1:4176`; `origin()`, not hardcoded backend 4175.

  await waitCond(
    ft,
    `(function(){ var v = window.__NOP_HOST_API_VERSION__; return typeof v === 'string' && /^\\d+\\.\\d+\\.\\d+$/.test(v); })()`,
    10_000,
    '__NOP_HOST_API_VERSION__ semver',
  );

  const engines = await ft.evaluate<{ flux?: unknown }>(`(function(){
    var registry = window.__NOP_SHARED__; return { flux: registry ? registry['@nop-chaos/flux'] : undefined };
  })()`);
  if (engines.flux === undefined || engines.flux === null)
    throw new Error('@nop-chaos/flux not shared');

  // injected extension replaces login page (harbor variant); proof extension loaded through proxy.
  await sleep(ft, 1000);
  const harbor = await ft.evaluate<boolean>(
    `(function(){ return (document.body.innerText || '').includes('Extension Harbor'); })()`,
  );
  // reuse harbor login probe; don't require `_ft.login` (non-harbor apps).
  if (harbor)
    await ft.evaluate(
      `(function(){ var b=document.querySelector('button[type=submit]');b&&b.click();})()`,
    );
  else {
    const needsLogin = await ft.evaluate<boolean>(
      "Boolean(document.querySelector('#login-username'))",
    );
    if (needsLogin) {
      await ft.locator('#login-username').fill('nop');
      await ft.locator('#login-password').fill('123');
      await ft.evaluate(
        `(function(){var b=document.querySelector('button[type=submit]');b&&b.click();})()`,
      );
    }
  }
  // `loginVariant === 'harbor'`
  if (!harbor) throw new Error('loginVariant != harbor; extension not injected?');
  await sleep(ft, 1200);
  const hash = await ft.evaluate<string>('window.location.hash');
  if (!/#\/dashboard$/.test(hash)) throw new Error(`hash ${hash}`);

  await ft.goto(origin() + '/#/examples/extension-harbor');
  await assertText(ft, 'Extension Builtin Page');
  await assertText(ft, 'How it works');

  // ---- original test 2 ----
  // `page.request` / Node `fetch` in Playwright → in-page `fetch`; no `node:fs`.
  const manifest = await ft.evaluate<{
    status: number;
    body: { id?: string; name?: string; entry?: string; styleAssets?: string[]; assets?: string[] };
  }>(`(async function(){
    var r = await fetch('http://127.0.0.1:4180/extension.json'); var body = await r.json(); return { status: r.status, body: body };
  })()`);
  if (manifest.status !== 200) throw new Error(`extension.json status ${manifest.status}`);
  if (manifest.body.id !== 'example-extension-demo') throw new Error(`id ${manifest.body.id}`);
  if (manifest.body.name !== 'Harbor Operations Suite')
    throw new Error(`name ${manifest.body.name}`);
  if (!/^\.\/assets\/.*\.js$/.test(manifest.body.entry ?? ''))
    throw new Error(`entry ${manifest.body.entry}`);
  if (!((manifest.body.styleAssets ?? []).length > 0)) throw new Error('no styleAssets');
  const assets = manifest.body.assets ?? [];
  const hasSvg = assets.some((a) => typeof a === 'string' && /\.svg$/.test(a));
  if (!hasSvg) throw new Error(`assets no svg: ${JSON.stringify(assets)}`);
}
