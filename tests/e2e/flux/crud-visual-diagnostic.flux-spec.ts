/**
 * Migrated from tests/e2e/crud-visual-diagnostic.spec.ts (Playwright).
 * Output-only visual diagnostic; original `waitForTimeout(1500)`, console
 * output, `expect(data).toBeTruthy`. Requires flux-prototype 4177.
 * No Playwright; no chained locators; no `waitForTimeout`. No `process`.
 */
import { sleep, type Ft } from './_ft';
import { navigateToProducts } from './_ft_prototype';

export default async function crudVisualDiagnostic(ft: Ft) {
  await navigateToProducts(ft);
  await sleep(ft, 1500);

  const data = await ft.evaluate<Record<string, unknown>>(`(function(){
    var out = {};
    var thSel = "[data-slot='crud-table'] .nop-table thead th";
    var th = document.querySelector(thSel);
    if (th) { var cs = getComputedStyle(th); out.thead_th_bg = cs.backgroundColor; out.thead_th_border = cs.border; out.thead_th_borderBottom = cs.borderBottom; out.thead_th_text = (th.textContent || '').trim(); out.thead_th_textAlign = cs.textAlign; }
    var crudWrapper = document.querySelector('.nop-crud');
    if (crudWrapper) { var w = getComputedStyle(crudWrapper); out.crudWrapper = { border: w.border, background: w.backgroundColor, padding: w.padding }; }
    var firstRow = document.querySelector("[data-slot='crud-table'] .nop-table tbody tr[data-slot='table-row']");
    if (firstRow) {
      var cells = Array.from(firstRow.querySelectorAll('td')); out.firstRow_cellCount = cells.length;
      out.firstRow_cells = cells.slice(0, 3).map(function (c) { var ccs = getComputedStyle(c); return { text: ((c.textContent || '').trim().slice(0, 30)), borderLeft: ccs.borderLeft, borderRight: ccs.borderRight, borderTop: ccs.borderTop, borderBottom: ccs.borderBottom, textAlign: ccs.textAlign }; });
    }
    var footer = document.querySelector("[data-slot='crud-footer']"); var tableEl = document.querySelector("[data-slot='crud-table'] .nop-table");
    if (footer && tableEl) {
      var fcs = getComputedStyle(footer); var fr = footer.getBoundingClientRect(); var tr = tableEl.getBoundingClientRect();
      out.footer_vs_table = { footerPadding: fcs.padding, footerPaddingLeft: fcs.paddingLeft, footerPaddingRight: fcs.paddingRight, footerJustifyContent: fcs.justifyContent, footerDisplay: fcs.display, tableLeft: Math.round(tr.left), tableRight: Math.round(tr.right), footerLeft: Math.round(fr.left), footerRight: Math.round(fr.right), gap_tableBottom_to_footerTop: Math.round(fr.top - tr.bottom) };
    }
    var allHeaders = Array.from(document.querySelectorAll(thSel)).map(function (h) { return (h.textContent || '').trim(); });
    out.allColumnHeaders = allHeaders; return out;
  })()`);

  console.log(
    '\n========== [flux-prototype] visual diagnostic ==========\n' + JSON.stringify(data, null, 2),
  );
  if (!data) throw new Error('no data');
}
