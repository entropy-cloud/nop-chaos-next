/**
 * Migrated from tests/e2e/flow-editor.spec.ts (Playwright).
 * Flow editor: grouped palette, canvas editing, minimap, seeded demo routes.
 * No Playwright; NO chained locators; `dblclick` (runtime `FtLocator.dblclick`
 * exposed by `_ft`, not Playwright `page.locator(...).dispatchEvent`);
 * labeled inputs resolved + marked for `ft.locator(...).fill`; app i18n.
 */
import { applyRouteStubs, login, sleep, type Ft } from './_ft';

const demoRoutesMenuResponse = {
  status: 0,
  data: {
    children: [
      {
        id: 'flow-editor',
        displayName: 'Flow Editor',
        routePath: '/flow-editor',
        component: 'flow-editor',
        hidden: false,
        meta: { sort: 1 },
        children: [
          {
            id: 'flow-editor-list',
            displayName: 'Flow Editor',
            routePath: '/flow-editor',
            component: 'flow-editor',
            hidden: false,
          },
          {
            id: 'flow-editor-edit',
            displayName: 'Flow Editor Edit',
            routePath: '/flow-editor/:id',
            component: 'flow-editor/:id',
            hidden: true,
          },
        ],
      },
    ],
  },
};

/** Resolve a `label` matching `labelPatternSource`, find sibling `input/textarea`, mark it, return selector. */
async function resolveLabeledInput(ft: Ft, labelPatternSource: string): Promise<string> {
  const id = await ft.evaluate<string | null>(`(function(){
    var re = new RegExp(${JSON.stringify(labelPatternSource)}, 'i');
    var label = Array.from(document.querySelectorAll('label')).find(function(l){ return re.test(l.textContent || ''); });
    if (!label) return null;
    var root = label.parentElement || label;
    var input = (label.htmlFor && document.getElementById(label.htmlFor)) || null;
    if (!input) {
      var candidates = Array.from(root.querySelectorAll('textarea,input'));
      input = candidates.find(function (i) {
        var t = (i.type || '').toLowerCase();
        return t !== 'checkbox' && t !== 'radio' && t !== 'hidden' && i.getAttribute('aria-hidden') !== 'true';
      }) || null;
    }
    if (!input && root.tagName === 'LABEL' && root.parentElement) {
      var sib = Array.from(root.parentElement.querySelectorAll('textarea,input'));
      input = sib.find(function (i) {
        var t = (i.type || '').toLowerCase();
        return t !== 'checkbox' && t !== 'radio' && t !== 'hidden' && i.getAttribute('aria-hidden') !== 'true';
      }) || null;
    }
    if (!input) return null;
    if (!input.id) input.id = '__fluxProbeInput__' + Math.floor(Math.random() * 1e9);
    return input.id;
  })()`);
  if (!id) throw new Error(`input for label matching ${labelPatternSource} not found`);
  return `#${id}`;
}

async function nodeCount(ft: Ft): Promise<number> {
  return ft.locator('[data-testid^="flow-node-"]').count();
}

async function waitNodeCount(ft: Ft, expected: number, timeoutMs = 10_000): Promise<void> {
  const start = Date.now();
  while (Date.now() - start < timeoutMs) {
    if ((await nodeCount(ft)) === expected) return;
    await sleep(ft, 300);
  }
  throw new Error(`node count ${await nodeCount(ft)} != ${expected}`);
}

async function waitVisible(ft: Ft, selector: string, timeoutMs = 10_000): Promise<void> {
  await ft.locator(selector, { timeoutMs }).waitFor('visible', { timeoutMs });
}

async function waitText(ft: Ft, selector: string, text: string, timeoutMs = 10_000): Promise<void> {
  const start = Date.now();
  while (Date.now() - start < timeoutMs) {
    const t = await ft
      .locator(selector)
      .text()
      .catch(() => '');
    if (t.includes(text)) return;
    await sleep(ft, 300);
  }
  throw new Error(`"${text}" not in ${selector}`);
}

export default async function flowEditor(ft: Ft) {
  await applyRouteStubs(ft, [['/r/SiteMapApi__getSiteMap', 200, demoRoutesMenuResponse]]);
  // FlowInspectorPanel uses responsive `hidden xl:flex`; require >= xl viewport.
  if (typeof (ft as { setViewportSize?: unknown }).setViewportSize === 'function') {
    await (
      ft as unknown as { setViewportSize: (w: number, h: number) => Promise<void> }
    ).setViewportSize(1440, 900);
  }
  await login(ft, 'nop', '123');
  await sleep(ft, 1500);
  // open Flow Library (app i18n / seeded titles; no process)
  await ft.evaluate(`(function(){
    var b = Array.from(document.querySelectorAll('button')).find(function(x){
      return /Flow Library|流程列表/.test((x.textContent||'').trim());
    }); if (b) b.click();
  })()`);
  await sleep(ft, 1500);

  // first row Edit (flat; no chaining)
  await ft.locator('main tbody tr', { timeoutMs: 15_000 }).waitFor('visible');
  await ft.evaluate(`(function(){
    var row = document.querySelector('main tbody tr'); if (!row) return;
    var b = Array.from(row.querySelectorAll('button')).find(function(x){ return /Edit|编辑/.test((x.textContent||'').trim()); });
    if (b) b.click();
  })()`);
  await sleep(ft, 1500);
  const hash = await ft.evaluate<string>('window.location.hash');
  if (!/\/flow-editor\/flow-101$/.test(hash)) throw new Error(`unexpected hash ${hash}`);

  await waitVisible(ft, '[data-testid="palette-item-task"]');
  await waitVisible(ft, '.react-flow__minimap');
  await waitNodeCount(ft, 6);

  await ft.locator('[data-testid="palette-add-task"]').click();
  await waitNodeCount(ft, 7);
  await waitVisible(ft, '[data-testid="flow-node-task-1"]');

  // rename via double-click + labeled textbox (name|名称|节点名称; en `Name`, zh `节点名称`)
  await ft.locator('[data-testid="flow-node-task-1"]').dblclick();
  await sleep(ft, 500);
  const nameInput = await resolveLabeledInput(ft, 'name|名称');
  await ft.locator(nameInput).fill('Automation approval task');
  await waitText(ft, '[data-testid="flow-node-task-1"]', 'Automation approval task', 10_000);

  // edge condition editing (condition|Condition|条件表达式; en `Condition expression`, zh `条件表达式`)
  const firstEdgeHitboxSel = '[data-testid^="edge-hitbox-"]';
  const firstEdgeLabelSel = '[data-testid^="edge-label-"]';
  await ft.locator(firstEdgeHitboxSel).first().dblclick();
  const condInput = await resolveLabeledInput(ft, 'condition|条件');
  await waitVisible(ft, condInput, 10_000);
  await ft.locator(condInput).fill('score > 80');
  await waitText(ft, firstEdgeLabelSel, 'score > 80', 10_000);
}
