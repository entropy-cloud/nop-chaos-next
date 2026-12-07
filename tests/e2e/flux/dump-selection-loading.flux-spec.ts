/**
 * Migrated from tests/e2e/dump-selection-loading.spec.ts (Playwright).
 * Header select-all: loading overlay + requests probe @0ms/@150ms/@750ms.
 * `page.on('request')`→injected `window.fetch` capture `/api/mock/products`
 * `__capturedRequests`; output-only original `expect(true).toBeTruthy`.
 * Requires flux-prototype 4177. No Playwright; no chained locators; no
 * `waitForTimeout`. No `process`.
 */
import { requestCaptureInitScript, sleep, type Ft } from './_ft';
import { navigateToProducts } from './_ft_prototype';

const CAPTURE_KEY = '__capturedRequests';

async function requestCount(ft: Ft): Promise<number> {
  return ft.evaluate<number>(`(function(){ return (window.${CAPTURE_KEY} || []).length; })()`);
}
async function requests(ft: Ft, from: number): Promise<string[]> {
  return ft.evaluate<string[]>(
    `(function(){ return (window.${CAPTURE_KEY} || []).slice(${from}); })()`,
  );
}

export default async function dumpSelectionLoading(ft: Ft) {
  await ft.addInitScript(requestCaptureInitScript('/api/mock/products', CAPTURE_KEY));
  await navigateToProducts(ft);
  await sleep(ft, 1000);

  const reqBefore = await requestCount(ft);

  const headerCheckboxSel =
    "[data-slot='crud-table'] .nop-table thead [data-slot='table-select-column'] [data-slot='checkbox']";
  await ft.locator(headerCheckboxSel).first().click();

  const probe = async (label: string) => {
    const p = await ft.evaluate<{ overlay: string | null; checked: string | null }>(`(function(){
      var overlay = document.querySelector("[data-slot='table-loading-overlay']");
      var checkbox = document.querySelector("[data-slot='crud-table'] thead [data-slot='table-select-column'] [data-slot='checkbox']");
      return { overlay: overlay ? ((overlay.textContent || '').trim().slice(0, 40)) : null, checked: checkbox ? checkbox.getAttribute('data-checked') : null };
    })()`);

    console.log(label, JSON.stringify(p));
  };

  await probe('after click @0ms   =');
  await sleep(ft, 150);
  await probe('after click @150ms =');
  await sleep(ft, 600); // total ~750ms from click @0; original probe @750
  await probe('after click @750ms =');
  const delta = (await requestCount(ft)) - reqBefore;

  console.log('requests delta =', delta, JSON.stringify(await requests(ft, reqBefore)));
}
