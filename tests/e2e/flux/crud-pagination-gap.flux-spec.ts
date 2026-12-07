/**
 * Migrated from tests/e2e/crud-pagination-gap.spec.ts (Playwright).
 * Table↔pagination gap measurement (original `waitForTimeout(800)`, console
 * output; `expect(data).toBeTruthy` only — verify `data` returned, don't
 * invent stricter original assertions). Requires flux-prototype 4177.
 * No Playwright; no chained locators; no `waitForTimeout`. No `process`.
 */
import { sleep, type Ft } from './_ft';
import { navigateToProducts } from './_ft_prototype';

export default async function crudPaginationGap(ft: Ft) {
  await navigateToProducts(ft);
  await sleep(ft, 800);

  const data = await ft.evaluate<Record<string, unknown>>(`(function(){
    var out = {};
    var lastRow = document.querySelector("[data-slot='crud-table'] .nop-table tbody tr[data-slot='table-row']:last-child");
    if (lastRow) { var r = lastRow.getBoundingClientRect(); out.lastRow = { bottom: Math.round(r.bottom), top: Math.round(r.top), height: Math.round(r.height) }; }
    var tableEl = document.querySelector("[data-slot='crud-table'] .nop-table");
    if (tableEl) {
      var tr = tableEl.getBoundingClientRect(); out.table = { bottom: Math.round(tr.bottom), top: Math.round(tr.top), height: Math.round(tr.height) };
      var tcs = getComputedStyle(tableEl); out.tableStyle = { marginBottom: tcs.marginBottom, paddingBottom: tcs.paddingBottom };
    }
    var pagWrapper = document.querySelector("[data-slot='crud-footer']");
    if (pagWrapper) {
      var pr = pagWrapper.getBoundingClientRect(); out.paginationWrapper = { bottom: Math.round(pr.bottom), top: Math.round(pr.top), height: Math.round(pr.height) };
      var pcs = getComputedStyle(pagWrapper); out.paginationWrapperStyle = { marginTop: pcs.marginTop, paddingTop: pcs.paddingTop, padding: pcs.padding, display: pcs.display, justifyContent: pcs.justifyContent };
    }
    var pagInner = document.querySelector("[data-slot='pagination'], [data-slot='pagination-item']");
    if (pagInner) { var pi = pagInner.getBoundingClientRect(); out.paginationInner = { bottom: Math.round(pi.bottom), top: Math.round(pi.top), height: Math.round(pi.height) }; }
    if (out.lastRow && out.paginationWrapper) { out.GAP_LASTROW_TO_PAGINATION_WRAPPER = Math.round(out.paginationWrapper.top - out.lastRow.bottom); }
    if (out.table && out.paginationWrapper) { out.GAP_TABLE_TO_PAGINATION_WRAPPER = Math.round(out.paginationWrapper.top - out.table.bottom); }
    return out;
  })()`);

  console.log(
    '\n========== [flux-prototype] table↔pagination gap ==========\n' +
      JSON.stringify(data, null, 2),
  );
  if (!data) throw new Error('no data');
}
