/**
 * Migrated from tests/e2e/extension-demo.spec.ts (Playwright).
 * Original `test.skip(PLAYWRIGHT_APP_MODE !== 'extension-demo')`. Flux-test
 * no `process`; convert to a SEPARATE `flux-test` invocation against an
 * `extension-demo` build (`apps/main/.env.extension-demo`,
 * `vite preview --mode extension-demo`, mock APIs, `__NOP_EXTENSIONS__`
 * demo extension alias). **Enabled branch not independently verified.**
 *
 * Page checks preserved: login variant `harbor`, `#/dashboard`,
 * `/#/examples/extension-harbor`, `Extension Builtin Page`, `How it works`,
 * `Extension Harbor Page` absent from `aside`. `page.goto`→`ft.goto`;
 * `page.locator`→`ft`. No chained locators; `aside.not.toContainText`→
 * in-page scan.
 */
import { origin, sleep, type Ft } from './_ft';

async function harborLogin(ft: Ft): Promise<'harbor' | 'standard'> {
  await ft.addInitScript('window.__FLUX_DEVTOOLS__ = true;');
  await ft.goto(origin() + '/#/auth/login');
  await sleep(ft, 1500);
  // extension replaces login page (harbor variant); rendered title `Extension Harbor`
  const harbor = await ft.evaluate<boolean>(
    `(function(){ return (document.body.innerText || '').includes('Extension Harbor'); })()`,
  );
  if (harbor) {
    // harbor login fields unknown; try common submit first; app extension provides its own auth.
    await ft.evaluate(
      `(function(){ var b=document.querySelector('button[type=submit]');b&&b.click();})()`,
    );
  } else {
    const needsLogin = await ft.evaluate<boolean>(
      "Boolean(document.querySelector('#login-username'))",
    );
    if (needsLogin) {
      await ft.locator('#login-username').fill('nop');
      await ft.locator('#login-password').fill('123');
      await ft.evaluate(
        `(function(){ var b=document.querySelector('button[type=submit]');b&&b.click();})()`,
      );
    }
  }
  await sleep(ft, 1500);
  return harbor ? 'harbor' : 'standard';
}

async function assertText(ft: Ft, text: string): Promise<void> {
  for (let i = 0; i < 40; i += 1) {
    if (
      await ft.evaluate<boolean>(
        `(function(){ return (document.body.innerText || '').includes(${JSON.stringify(text)}); })()`,
      )
    )
      return;
    await sleep(ft, 300);
  }
  throw new Error(`text not found: ${text}`);
}

export default async function extensionDemo(ft: Ft) {
  // original `test.skip(process.env.PLAYWRIGHT_APP_MODE !== 'extension-demo')`; converted separate invocation.
  const loginVariant = await harborLogin(ft);
  if (loginVariant !== 'harbor') throw new Error(`loginVariant ${loginVariant} != harbor`);

  const hash = await ft.evaluate<string>('window.location.hash');
  if (!/#\/dashboard$/.test(hash)) throw new Error(`hash ${hash}`);

  await ft.goto(origin() + '/#/examples/extension-harbor');
  await assertText(ft, 'Extension Builtin Page');
  await assertText(ft, 'How it works');

  const asideText = await ft.evaluate<string>(
    `(function(){ var a=document.querySelector('aside'); return a ? (a.innerText || '') : ''; })()`,
  );
  if (asideText.includes('Extension Harbor Page'))
    throw new Error('Extension Harbor Page in aside');
}
