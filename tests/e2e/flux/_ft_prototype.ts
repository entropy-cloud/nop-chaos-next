/**
 * Shared prototype-4177 helpers (flux-prototype server). No Playwright.
 */
import { sleep, type Ft } from './_ft';

export const PROTO_BASE_URL = 'http://127.0.0.1:4177';

export async function protoLogin(ft: Ft): Promise<void> {
  await ft.goto(PROTO_BASE_URL + '/#/auth/login');
  await sleep(ft, 1200);
  const needsLogin = await ft.evaluate<boolean>(
    "Boolean(document.querySelector('#login-username'))",
  );
  if (needsLogin) {
    await ft.locator('#login-username', { timeoutMs: 10_000 }).fill('proto');
    const hasPw = await ft.evaluate<boolean>('Boolean(document.querySelector("#login-password"))');
    if (hasPw) await ft.locator('#login-password', { timeoutMs: 10_000 }).fill('123');
    await ft.evaluate(
      `(function(){const b=document.querySelector('button[type=submit]');b&&b.click();})()`,
    );
    await sleep(ft, 1200);
  }
}

export async function navigateToProducts(ft: Ft): Promise<void> {
  await protoLogin(ft);
  // 系统管理
  let ok = await ft.evaluate<boolean>(`(function(){
    var nav = document.querySelector('[role="navigation"][aria-label="Primary navigation"]') || document.querySelector('nav[aria-label="Primary navigation"]') || document.querySelector('nav');
    var root = nav || document;
    var b = Array.from(root.querySelectorAll('button')).find(function (x) { return (x.textContent || '').trim() === '系统管理'; });
    if (!b) return false; b.click(); return true;
  })()`);
  if (!ok) throw new Error('nav 系统管理 not found');
  await sleep(ft, 500);
  // 产品管理
  for (let i = 0; i < 30; i += 1) {
    ok = await ft.evaluate<boolean>(`(function(){
      var nav = document.querySelector('[role="navigation"][aria-label="Primary navigation"]') || document.querySelector('nav[aria-label="Primary navigation"]') || document.querySelector('nav');
      var root = nav || document;
      var b = Array.from(root.querySelectorAll('button')).find(function (x) { return (x.textContent || '').trim() === '产品管理'; });
      if (!b) return false; b.click(); return true;
    })()`);
    if (ok) break;
    await sleep(ft, 300);
  }
  if (!ok) throw new Error('nav 产品管理 not found');
  // 无线蓝牙耳机
  for (let i = 0; i < 60; i += 1) {
    const ready = await ft.evaluate<boolean>(
      `(function(){ return (document.body.innerText || '').includes('无线蓝牙耳机'); })()`,
    );
    if (ready) break;
    await sleep(ft, 300);
  }
  await sleep(ft, 800);
}
