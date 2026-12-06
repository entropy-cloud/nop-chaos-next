interface Ft {
  addInitScript(source: string): Promise<void>;
  goto(url: string): Promise<void>;
  evaluate<T = unknown>(expression: string): Promise<T>;
  locator(
    selector: string,
    options?: { timeoutMs?: number },
  ): {
    waitFor(s?: string, o?: { timeoutMs?: number }): Promise<void>;
    fill(v: string): Promise<void>;
    click(): Promise<void>;
    count(): Promise<number>;
  };
  getByRole(
    role: string,
    options?: { name?: RegExp },
  ): { click(): Promise<void>; waitFor(s?: string, o?: { timeoutMs?: number }): Promise<void> };
  getByText(
    text: string | RegExp,
    options?: { exact?: boolean },
  ): { waitFor(s?: string, o?: { timeoutMs?: number }): Promise<void> };
  keyboard: { press(k: string): Promise<void> };
}

export default async function probe(ft: Ft) {
  await ft.addInitScript('window.__FLUX_DEVTOOLS__ = true;');
  await ft.goto('http://127.0.0.1:4175/#/auth/login');
  const needsLogin = await ft.evaluate<boolean>(
    "Boolean(document.querySelector('#login-username'))",
  );
  if (needsLogin) {
    await ft.locator('#login-username', { timeoutMs: 10_000 }).fill('nop');
    await ft.locator('#login-password', { timeoutMs: 10_000 }).fill('123');
    await ft.getByRole('button', { name: /login|登录/i }).click();
    await ft.locator('#login-username', { timeoutMs: 15_000 }).waitFor('hidden');
  }
  await ft
    .locator('aside, nav', { timeoutMs: 30_000 })
    .waitFor('visible')
    .catch(() => undefined);
  let clicked = false;
  for (let i = 0; i < 60; i += 1) {
    clicked = await ft.evaluate<boolean>(`(function(){
      const b = Array.from(document.querySelectorAll('button')).find((x) => (x.textContent || '').trim() === 'Flux Batch ids 验证');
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
  await ft.goto('http://127.0.0.1:4175/#/flux-ids-batch');
  for (let i = 0; i < 40; i += 1) {
    const ok = await ft.evaluate<boolean>(
      'document.querySelectorAll("[data-slot=checkbox]").length === 4',
    );
    if (ok) break;
    await ft
      .locator('#__never__', { timeoutMs: 500 })
      .waitFor('attached')
      .catch(() => undefined);
  }
  const before = await ft.evaluate<string>(`(function(){
    const cbs = Array.from(document.querySelectorAll('[data-slot="checkbox"]'));
    return 'CB:' + cbs.length + ' BUTTONS:' + Array.from(document.querySelectorAll('button')).map((b)=>(b.textContent||'').trim()).filter(Boolean).join('|');
  })()`);
  // select rows 1 & 2
  for (const idx of [1, 2]) {
    await ft.evaluate<number>(`(function(){
      const cbs = Array.from(document.querySelectorAll('[data-slot="checkbox"]'));
      const el = cbs[${idx}];
      if (el) { (el.querySelector('button') || el).click(); return 1; }
      return 0;
    })()`);
  }
  const afterSel = await ft.evaluate<string>(`(function(){
    const btns = Array.from(document.querySelectorAll('button')).filter((b)=>(b.textContent||'').includes('批量删除'));
    return 'BTNS:' + btns.map((b)=>b.textContent+'/disabled='+b.disabled).join('|');
  })()`);
  await ft.evaluate(`(function(){
    const b = Array.from(document.querySelectorAll('button')).find((x)=>(x.textContent||'').includes('批量删除'));
    if (b && !b.disabled) b.click();
  })()`);
  for (let i = 0; i < 20; i += 1) {
    await ft
      .locator('#__never__', { timeoutMs: 500 })
      .waitFor('attached')
      .catch(() => undefined);
  }
  const after = await ft.evaluate<string>(`(function(){
    const main = (document.querySelector('#main-content') || document.body).innerText.slice(0, 1500);
    const logs = (window.__fluxDebug || []).filter((e) => e.phase === 'diagnostic' || e.phase === 'error').slice(-20).map((e) => JSON.stringify(e).slice(0, 300));
    return 'MAIN:\\n' + main + '\\nLOGS:\\n' + logs.join('\\n');
  })()`);
  throw new Error('PROBE_START\n' + before + '\n' + afterSel + '\n' + after + '\nPROBE_END');
}
