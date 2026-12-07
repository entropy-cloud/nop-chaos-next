/**
 * Migrated from tests/e2e/crud-pagination-i18n.spec.ts (Playwright).
 * zh-CN renders `第 X-Y 条，共 N 条`; i18n key consumed.
 * Requires flux-prototype 4177; `--base-url http://127.0.0.1:4177`. Separate
 * prototype project (not mock-4175 `--dir`). No Playwright; no chained
 * locators; no `waitForTimeout`; `waitForTimeout(800)`→retry; `.last()`.
 */
import { sleep, type Ft } from './_ft';
import { navigateToProducts } from './_ft_prototype';

export default async function crudPaginationI18n(ft: Ft) {
  await navigateToProducts(ft);
  const sel = "[data-slot='table-pagination'] .whitespace-nowrap";
  await sleep(ft, 300);
  const rangeText = await ft.locator(sel).last().text();

  console.log('[i18n] zh range =', rangeText);
  if (!/第 1-10 条，共 15 条/.test(rangeText)) {
    throw new Error(`range "${rangeText}" !~ /第 1-10 条，共 15 条/`);
  }
}
