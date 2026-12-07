/**
 * Migrated from tests/e2e/ai-workbench-styles.spec.ts (Playwright).
 * Semantic-token color checks: AI workbench `Regenerate`/`Generate answer` +
 * master-detail `Batch delete`. No Playwright; no chained locators; no
 * waitForTimeout/networkidle; original `test.describe.serial` + `test.slow`
 * → sequential + `--timeout`. Bilingual matching; preserve exact CSS token
 * references + browser-normalized equality + `rgb(0,0,0)` check.
 */
import { login, clickNav, sleep, type Ft } from './_ft';

async function expectSemanticColors(
  ft: Ft,
  markerId: string,
  cssValues: { background: string; foreground: string },
): Promise<void> {
  const styles = await ft.evaluate<{
    color: string;
    backgroundColor: string;
    expectedColor: string;
    expectedBackgroundColor: string;
    className: string;
  }>(
    `(function(){
      var el = document.querySelector('[data-probe-tag="${markerId}"]');
      if (!el) throw new Error('element not found: ' + ${JSON.stringify(markerId)});
      var background = ${JSON.stringify(cssValues.background)};
      var foreground = ${JSON.stringify(cssValues.foreground)};
      var buttonStyle = getComputedStyle(el);
      var reference = document.createElement('div');
      reference.style.color = foreground;
      reference.style.backgroundColor = background;
      reference.style.position = 'fixed';
      reference.style.opacity = '0';
      reference.style.pointerEvents = 'none';
      document.body.appendChild(reference);
      var referenceStyle = getComputedStyle(reference);
      var result = {
        color: buttonStyle.color,
        backgroundColor: buttonStyle.backgroundColor,
        expectedColor: referenceStyle.color,
        expectedBackgroundColor: referenceStyle.backgroundColor,
        className: typeof el.className === 'string' ? el.className : ''
      };
      reference.remove();
      return result;
    })()`,
  );
  if (styles.backgroundColor !== styles.expectedBackgroundColor) {
    throw new Error(`background ${styles.backgroundColor} != ${styles.expectedBackgroundColor}`);
  }
  if (styles.color !== styles.expectedColor) {
    throw new Error(`color ${styles.color} != ${styles.expectedColor}`);
  }
  if (styles.color === 'rgb(0, 0, 0)') throw new Error('color is rgb(0,0,0)');
}

/** Find a `button,[role=button]` whose trimmed text matches `namePattern`; tag it; return marker id. */
async function findButton(
  ft: Ft,
  containerSelector: string,
  namePattern: RegExp,
  tag: string,
): Promise<string> {
  const found = await ft.evaluate<boolean>(`(function(){
    var root = document.querySelector(${JSON.stringify(containerSelector)}) || document;
    var re = new RegExp(${JSON.stringify(namePattern.source)}, ${JSON.stringify(namePattern.flags || 'i')});
    var btns = Array.from(root.querySelectorAll('button, [role="button"]'));
    var b = btns.find(function (x) { return re.test((x.textContent || '').trim()); });
    if (!b) return false;
    b.setAttribute('data-probe-tag', ${JSON.stringify(tag)});
    return true;
  })()`);
  if (!found) throw new Error(`button ${namePattern} in ${containerSelector} not found`);
  return tag;
}

async function assertEnabled(ft: Ft, tag: string): Promise<void> {
  const ok = await ft.evaluate<boolean>(`(function(){
    var el = document.querySelector('[data-probe-tag="${tag}"]');
    if (!el) return false;
    return !(el).disabled && (el).getAttribute('aria-disabled') !== 'true';
  })()`);
  if (!ok) throw new Error(`button ${tag} not enabled`);
}

export default async function aiWorkbenchStyles(ft: Ft) {
  // original: mockLogin admin/123456; apps/main mock uses nop/123 — bilingual
  await login(ft, 'nop', '123');

  // --- regenerate semantic secondary colors ---
  await clickNav(ft, 'AI Workbench', '#/ai-workbench');
  await sleep(ft, 1500);
  const regen = await findButton(ft, 'body', /Regenerate|重新生成/i, '__regen');
  await expectSemanticColors(ft, regen, {
    background: 'hsl(var(--secondary))',
    foreground: 'hsl(var(--secondary-foreground))',
  });

  // --- generate semantic primary colors ---
  const gen = await findButton(ft, 'body', /Generate answer|生成回答/i, '__gen');
  await expectSemanticColors(ft, gen, {
    background: 'hsl(var(--primary))',
    foreground: 'hsl(var(--primary-foreground))',
  });

  // --- master-detail batch delete semantic destructive colors ---
  await clickNav(ft, 'Master Detail', '#/data-management/master-detail');
  await sleep(ft, 1500);
  // `clickNav` only clicks `name`; retry bilingual for this app's `主子表示例`.
  const opened = await ft.evaluate<boolean>(`(function(){
    if (document.querySelector('[data-slot="crud-table"]')) return true; return false;
  })()`);
  if (!opened) {
    await ft.evaluate(`(function(){
      var b = Array.from(document.querySelectorAll('button')).find(function (x) { return (x.textContent||'').trim() === '主子表示例'; });
      if (b) b.click();
    })()`);
    await sleep(ft, 1500);
  }

  // select first data row checkbox (apps/main `主子表示例` table; `force`
  // unavailable; verify enabled before checking color). No chained locator.
  await ft.locator("main table tbody tr [data-slot='checkbox']").first().click();
  await sleep(ft, 800);

  const batchDel = await findButton(ft, 'main', /Batch delete|批量删除/i, '__batchDel');
  await assertEnabled(ft, batchDel);
  await expectSemanticColors(ft, batchDel, {
    background: 'color-mix(in oklab, hsl(var(--destructive)) 10%, transparent)',
    foreground: 'hsl(var(--destructive))',
  });
}
