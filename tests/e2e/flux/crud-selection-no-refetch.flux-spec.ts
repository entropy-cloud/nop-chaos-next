/**
 * Migrated from tests/e2e/crud-selection-no-refetch.spec.ts (Playwright).
 * Regression: selection checkboxes must NOT trigger CRUD refetch; selection
 * still toggles. `page.on('request')`→`_ft.requestCaptureInitScript`
 * (window.fetch wrapper matching `/api/mock/products`; method+URL; record
 * `__capturedRequests`; no request body by default). Requires flux-prototype
 * 4177 `--base-url`. No Playwright; no chained locators; no `waitForTimeout`;
 * no `networkidle`. No-refetch + `data-checked` + select-all preserved.
 */
import { requestCaptureInitScript, sleep, type Ft } from './_ft';
import { navigateToProducts } from './_ft_prototype';

const CAPTURE_KEY = '__capturedRequests';

async function requestCount(ft: Ft): Promise<number> {
  return ft.evaluate<number>(
    `(function(){ var r = window.${CAPTURE_KEY} || []; return r.length; })()`,
  );
}

async function requests(ft: Ft, from: number): Promise<string[]> {
  return ft.evaluate<string[]>(
    `(function(){ var r = window.${CAPTURE_KEY} || []; return r.slice(${from}); })()`,
  );
}

export default async function crudSelectionNoRefetch(ft: Ft) {
  await ft.addInitScript(requestCaptureInitScript('/api/mock/products', CAPTURE_KEY));
  await navigateToProducts(ft);

  const before = await requestCount(ft);

  // first row checkbox `[data-slot=checkbox]`; no chained locator; no `force`.
  const rowCheckboxSel =
    "[data-slot='crud-table'] .nop-table tbody [data-slot='table-select-cell'] [data-slot='checkbox']";
  await ft.locator(rowCheckboxSel).first().click();
  await sleep(ft, 600);

  if ((await requestCount(ft)) !== before) {
    throw new Error(
      `row checkbox triggered refetch; reqs=${JSON.stringify(await requests(ft, before))}`,
    );
  }
  // `data-checked` attribute present (original `toHaveAttribute('data-checked','')`)
  const rowChecked = await ft.evaluate<boolean>(`(function(){
    var el = document.querySelector(${JSON.stringify(rowCheckboxSel)}); if (!el) return false;
    return el.getAttribute('data-checked') === '' || el.getAttribute('aria-checked') === 'true';
  })()`);
  if (!rowChecked) throw new Error('row checkbox data-checked not set');
  // attribute exactly `data-checked=""` if present
  const attr = await ft
    .locator(rowCheckboxSel)
    .first()
    .attr('data-checked')
    .catch(() => null);
  if (attr !== null && attr !== '') throw new Error(`data-checked="${attr}"`);

  // select-all header checkbox
  const headerCheckboxSel =
    "[data-slot='crud-table'] .nop-table thead [data-slot='table-select-column'] [data-slot='checkbox']";
  await ft.locator(headerCheckboxSel).first().click();
  await sleep(ft, 600);
  if ((await requestCount(ft)) !== before) {
    throw new Error(
      `header checkbox triggered refetch; reqs=${JSON.stringify(await requests(ft, before))}`,
    );
  }
}
