import type { Locator, Page } from '@playwright/test';
import type { EngineAdapter } from './types';
import { DEFAULT_DIALOG_TIMEOUT, DEFAULT_LIST_TIMEOUT } from './types';

export class FluxAdapter implements EngineAdapter {
  engineName = 'flux';

  // ── 就绪等待契约（plan 593 DOM 契约；替代 networkidle / sleep / 轮询 / force-click） ──
  //
  // 真相来源：nop-chaos-flux plan 593 的四个契约测试——
  //   form-load-state-contract.test.tsx（C1）、crud-load-state-contract.test.tsx（C2/C3）、
  //   overlay-close-lifecycle-contract.test.tsx（C4）、alert-dialog-action-loading-contract.test.tsx（C5）。

  /**
   * 等待 CRUD 列表加载 settle。
   *
   * 契约：`.nop-crud` 根发布 `data-load-state`（C2）。值非 `loading` 即"可交互"：
   * `ready`（loadAction 成功）/ `idle`（无 loadAction，inline data）/ `error`（失败已 settle）。
   * 首帧 loadAction 时为 `loading`——本等待覆盖"挂载后尚未查询"的窗口（旧 W1/W6 的根因）。
   */
  async waitForCrudSettled(page: Page, timeoutMs = DEFAULT_LIST_TIMEOUT): Promise<void> {
    await page
      .locator('.nop-crud[data-load-state]:not([data-load-state="loading"])')
      .first()
      .waitFor({ state: 'attached', timeout: timeoutMs });
  }

  /**
   * 等待 CRUD 完成一次**重新查询**（分页/排序/搜索/刷新触发）。
   *
   * 与 `waitForCrudSettled` 的区别：先给状态机一个进入 `loading` 的机会（有界），再等
   * settle——避免"调用时尚未开始查询、settle 条件立刻满足"的竞态。
   */
  async waitForCrudReload(page: Page, timeoutMs = DEFAULT_LIST_TIMEOUT): Promise<void> {
    await page
      .locator('.nop-crud[data-load-state="loading"]')
      .first()
      .waitFor({ state: 'attached', timeout: Math.min(1_500, timeoutMs) })
      .catch(() => {});
    await this.waitForCrudSettled(page, timeoutMs);
  }

  /**
   * 等待表单 loadAction settle（编辑弹窗回填完成的前置）。
   *
   * 契约：`.nop-form` 根发布 `data-load-state`（C1）。编辑表单 loadAction 回填
   * `setValues()` 完成前填写字段会被覆盖——`loaded` / `idle`（无 loadAction）即安全
   * （旧 W2 的 input 轮询 + 300ms 的替代）。
   */
  async waitForFormSettled(scope: Locator, timeoutMs = DEFAULT_DIALOG_TIMEOUT): Promise<void> {
    await scope
      .locator('.nop-form[data-load-state]:not([data-load-state="loading"])')
      .first()
      .waitFor({ state: 'attached', timeout: timeoutMs });
  }

  /** 等待下拉菜单打开（`data-open` 契约，C4）——替代展开后的固定 sleep。 */
  async waitForMenuOpen(page: Page, timeoutMs = 5_000): Promise<void> {
    await page
      .locator('[data-slot="dropdown-menu-content"][data-open]')
      .first()
      .waitFor({ state: 'visible', timeout: timeoutMs });
  }

  /** 等待指定弹层 detach（`data-slot` 契约的完成信号，C4）。 */
  async waitForOverlayDetached(
    page: Page,
    slotSelector: string,
    timeoutMs = 10_000,
  ): Promise<void> {
    await page
      .locator(slotSelector)
      .first()
      .waitFor({ state: 'detached', timeout: timeoutMs })
      .catch(() => {});
  }

  /**
   * 等待所有弹层关闭残留清空：无打开的 popup、无 modal inert backdrop。
   *
   * 契约：行操作下拉关闭后 exit 动画窗口内全屏 `[data-base-ui-inert]` 会拦截指针
   * （C4）——点击列表控件前必须先等它消失（替代 `click({ force: true })`）。
   */
  async waitForOverlaysClosed(page: Page, timeoutMs = 10_000): Promise<void> {
    await page
      .waitForFunction(
        () => {
          const openPopup = document.querySelector(
            '[data-slot="dropdown-menu-content"][data-open],' +
              '[data-slot="popover-content"][data-open],' +
              '[data-slot="alert-dialog-content"][data-open],' +
              '[data-slot="dialog-content"][data-open]',
          );
          return !openPopup && !document.querySelector('[data-base-ui-inert]');
        },
        undefined,
        { timeout: timeoutMs },
      )
      .catch(() => {});
  }

  // ── CRUD 容器 ──

  crudContainer(page: Page): Locator {
    return page.locator('.nop-crud').first();
  }

  table(page: Page): Locator {
    return page.locator('.nop-table').first();
  }

  rows(page: Page): Locator {
    return page.locator('[data-slot="table-body"] tr[data-slot="table-row"]');
  }

  async cellValue(row: Locator, fieldName: string, _columnHeaders: string[]): Promise<string> {
    // 契约（flux-guide 13-testing.md "字段定位契约"）：表格单元格 td[data-field="colName"]。
    // 按列名直读，替代 td:nth-child(N) + 占位空表头的列索引偏移修正。
    const cell = row.locator(`td[data-field="${fieldName}"]`).first();
    if (await cell.count().then((c) => c > 0)) {
      return ((await cell.textContent()) ?? '').trim();
    }
    return '';
  }

  addButton(page: Page): Locator {
    return page
      .locator('[data-slot="crud-toolbar-main"] button')
      .filter({ hasText: /新增|Add|添加/ })
      .first();
  }

  queryButton(page: Page): Locator {
    return page
      .locator('[data-slot="crud-query"] button')
      .filter({ hasText: /查询|搜索|Search/ })
      .first();
  }

  async rowAction(row: Locator, actionNamePattern: RegExp): Promise<void> {
    const page = row.page();
    const actionContainer = row.locator('[data-slot="table-actions"]').first();
    const button = actionContainer
      .getByRole('button')
      .filter({ hasText: actionNamePattern })
      .first();
    if (await button.count().then((c) => c > 0)) {
      await button.click();
      return;
    }

    // 操作在"更多"下拉菜单中 → 展开 dropdown，等 `data-open` 契约后点菜单项。
    // 契约（plan 593 C4）：替代旧的"展开后固定 sleep 300ms"——菜单未完全打开时
    // 点击会落空（W5 根因）；等 `[data-open]` 是确定性的。
    const moreButton = row
      .getByRole('button')
      .filter({ hasText: /更多|More/ })
      .first();
    if (await moreButton.count().then((c) => c > 0)) {
      await moreButton.click();
      await this.waitForMenuOpen(page);
      const menuItem = page
        .locator('[data-slot="dropdown-menu-item"], [role="menuitem"]')
        .filter({ hasText: actionNamePattern })
        .first();
      if (await menuItem.count().then((c) => c > 0)) {
        await menuItem.click();
        // 等菜单 detach（完成信号，C4）——关闭残留窗口内指针下元素已更替（W5 机制）。
        await this.waitForOverlayDetached(page, '[data-slot="dropdown-menu-content"]');
        return;
      }
    }

    const fallback = row.getByRole('button').filter({ hasText: actionNamePattern }).first();
    await fallback.click();
  }

  // ── CRUD 搜索 ──

  searchField(page: Page, fieldName: string): Locator {
    // 契约：查询表单字段也是 wrap 字段，带 data-field；回退旧结构
    return page
      .locator('[data-slot="crud-query"]')
      .locator(
        `[data-field="${fieldName}"] input, [data-field="${fieldName}"] textarea, input[name="${fieldName}"], #${fieldName}-control`,
      )
      .first();
  }

  searchButton(page: Page): Locator {
    return page
      .locator('[data-slot="crud-query"] button[type="submit"]')
      .or(page.locator('[data-slot="crud-query"] button').filter({ hasText: /搜索|查询|Search/ }))
      .first();
  }

  refreshButton(page: Page): Locator {
    return page
      .locator('[data-slot="crud-toolbar-main"] button')
      .filter({ hasText: /刷新|Refresh/ })
      .first();
  }

  fieldInput(scope: Page | Locator, fieldName: string): Locator {
    const s = scope as Locator;
    // 契约：字段根 [data-field] 内的交互控件；非 wrap 字段回退 name / id
    return s
      .locator(
        `[data-field="${fieldName}"] input, [data-field="${fieldName}"] textarea, input[name="${fieldName}"], textarea[name="${fieldName}"], #${fieldName}-control`,
      )
      .first();
  }

  // ── 分页 / 排序 ──

  async setPageSize(page: Page, size: number): Promise<void> {
    const native = page.locator('[data-slot="table-pagination"] select').first();
    if (await native.isVisible().catch(() => false)) {
      await native.selectOption(String(size));
      // 契约等待替代 networkidle（C2）：等 CRUD 重新查询 settle。
      await this.waitForCrudReload(page);
      return;
    }
    // 分页控件未渲染（无分页或单页放得下）——按调用方语义视为已生效
  }

  async sortByColumn(page: Page, headerText: string): Promise<void> {
    const th = page.locator('th[data-slot="table-head"]').filter({ hasText: headerText }).first();
    if (!(await th.isVisible().catch(() => false))) return;
    const trigger = th.locator('[data-slot="table-sort"], button, [class*="sort"]').first();
    if (await trigger.count().then((c) => c > 0)) {
      await trigger.click();
    } else {
      await th.click();
    }
    // 契约等待替代 networkidle + 固定 600ms（C2）。
    await this.waitForCrudReload(page);
  }

  async goToPage(page: Page, n: number): Promise<boolean> {
    const link = page
      .locator('[data-slot="pagination"] [data-slot="pagination-link"]')
      .filter({ hasText: new RegExp(`^${n}$`) })
      .first();
    if (!(await link.isVisible().catch(() => false))) return false;
    const cls = (await link.getAttribute('class')) ?? '';
    if (/active|disabled|selected/.test(cls)) return false;
    await link.click();
    // 契约等待替代 networkidle + 固定 500ms（C2）。
    await this.waitForCrudReload(page);
    return true;
  }

  // ── 对话框 ──

  dialog(page: Page): Locator {
    return page.locator('[data-slot="dialog-surface"], [data-slot="dialog-content"]').first();
  }

  drawer(page: Page): Locator {
    return page.locator('[data-slot="drawer-surface"], [data-slot="drawer-content"]').first();
  }

  formField(dialog: Locator, fieldName: string): Locator {
    // 契约（flux-guide 13-testing.md）：字段根 .nop-field[data-field="name"]，
    // 含 checkbox/switch（它们的 ${name}-control id 不在 interactive 元素上）。
    return dialog.locator(`[data-field="${fieldName}"]`).first();
  }

  /** 按字段根 data-renderer 读取控件类型（契约属性，确定性分派）。 */
  private async fieldRendererType(field: Locator): Promise<string | undefined> {
    if (await field.count().then((c) => c === 0)) return undefined;
    const type = await field.getAttribute('data-renderer').catch(() => undefined);
    return type ?? undefined;
  }

  async setFieldValue(
    dialog: Locator,
    fieldName: string,
    value: string | boolean | number,
  ): Promise<void> {
    const page = dialog.page();
    const strValue = String(value);

    // ── 主路径：字段根 [data-field] + data-renderer 分派（契约） ──
    const field = this.formField(dialog, fieldName);
    const rendererType = await this.fieldRendererType(field);

    if (rendererType !== undefined) {
      if (typeof value === 'boolean') {
        // checkbox / switch：点击 interactive 元素切换 aria-checked
        const toggle = field.locator('[data-slot="checkbox"], [data-slot="switch"]').first();
        if (await toggle.count().then((c) => c > 0)) {
          const checked = await toggle.getAttribute('aria-checked');
          if ((checked === 'true') !== value) {
            await toggle.click();
            await page.waitForTimeout(300);
          }
          return;
        }
      }

      if (rendererType === 'select') {
        // select：点击 trigger 展开，按 data-value 精确选择选项
        await this.clickSelectOption(page, field, strValue);
        return;
      }

      // 其余 input 类控件（input-text / textarea / input-number / ...）：
      // fill 触发 React onChange → form store 更新
      const input = field
        .locator('input:not([type="checkbox"]):not([type="radio"]), textarea')
        .first();
      if (await input.count().then((c) => c > 0)) {
        await input.fill(strValue);
        return;
      }

      // 无 input/textarea（如只读视图）→ 尝试 textContent 写入
      await field.click().catch(() => {});
      return;
    }

    // ── 回退路径：无 data-field（旧 bundle / 非 wrap 字段） ──
    await this.setFieldValueLegacy(dialog, fieldName, value);
  }

  /** 旧 DOM 结构回退（data-slot / ${name}-control / combobox label 匹配）。 */
  private async setFieldValueLegacy(
    dialog: Locator,
    fieldName: string,
    value: string | boolean | number,
  ): Promise<void> {
    const page = dialog.page();
    const strValue = String(value);

    if (typeof value === 'boolean') {
      const checkbox = dialog
        .locator(`#${fieldName}-control-label [data-slot="checkbox"][role="checkbox"]`)
        .first();
      if (await checkbox.count().then((c) => c > 0)) {
        const ariaChecked = await checkbox.getAttribute('aria-checked');
        if ((ariaChecked === 'true') !== value) await checkbox.click();
        return;
      }
      const switchEl = dialog
        .locator(`#${fieldName}-control-label [data-slot="switch"][role="switch"]`)
        .first();
      if (await switchEl.count().then((c) => c > 0)) {
        const ariaChecked = await switchEl.getAttribute('aria-checked');
        if ((ariaChecked === 'true') !== value) {
          await switchEl.click();
          await page.waitForTimeout(300);
        }
        return;
      }
    }

    const nativeField = dialog
      .locator(`input[name="${fieldName}"], textarea[name="${fieldName}"], #${fieldName}-control`)
      .first();
    if (await nativeField.count().then((c) => c > 0)) {
      const tagName = await nativeField.evaluate((el: Element) => el.tagName);
      const inputType = await nativeField
        .evaluate((el: Element) => (el as HTMLInputElement).type)
        .catch(() => '');
      const isInsideCombobox = await nativeField
        .evaluate((el: Element) => !!el.closest('[role="combobox"]'))
        .catch(() => false);
      if (
        tagName === 'INPUT' &&
        inputType !== 'checkbox' &&
        inputType !== 'radio' &&
        !isInsideCombobox
      ) {
        await nativeField.fill(strValue);
        return;
      }
      if (tagName === 'TEXTAREA') {
        await nativeField.fill(strValue);
        return;
      }
      if (tagName === 'SELECT') {
        await nativeField.selectOption({ label: strValue });
        return;
      }
    }

    const comboTrigger = dialog.locator(`#${fieldName}-control`).first();
    if (await comboTrigger.count().then((c) => c > 0)) {
      await comboTrigger.click();
      await page.waitForTimeout(400);
      if (await this.clickVisibleComboboxItem(page, strValue)) {
        await page.waitForTimeout(300);
        return;
      }
      await comboTrigger.click();
      await page.waitForTimeout(400);
      if (await this.clickVisibleComboboxItem(page, strValue)) {
        await page.waitForTimeout(300);
        return;
      }
    }

    const labelField = dialog.getByLabel(fieldName);
    if (await labelField.count().then((c) => c > 0)) {
      await labelField.fill(strValue).catch(() => {});
    }
  }

  /**
   * 契约：select 的选项是 `[data-slot="combobox-item"][data-value="<value>"]`。
   *
   * 三个坑（都实测踩过，改动前请先读）：
   *
   * 1. **原生 `el.click()` 是有效的**——Base UI `ComboboxItem` 的 `onClick` 直接接到
   *    `commitSelection`，不需要 pointerdown/mousedown 事件链。用原生 click 还能绕开
   *    Playwright 在 Base UI 上的 actionability 超时（弹层动画期间尤其明显）。
   * 2. **"已打开"的唯一正确判据是 `[data-slot="combobox-content"][data-open]`**——
   *    关闭的弹层 DOM 不卸载（退出动画需要）。三种错法都实测踩过：
   *    `.first()` 会取到别的字段已关闭弹层的隐藏项，把"已开"误判成"未开"；
   *    `:not([data-closed])` 更糟——**从未打开过**的弹层既无 `data-closed` 也无
   *    `data-open`，会被误判成"已打开"；
   *    `:visible` 结果正确但依赖几何与动画时序，`data-open` 是语义判据，更稳。
   * 3. **触发器是 `[data-slot="input-group"]`**，本渲染路径没有 `combobox-trigger`
   *    （下拉按钮是 `input-group-button`，输入框带 `role="combobox"`）。候选按序探测。
   */
  private async clickSelectOption(page: Page, field: Locator, value: string): Promise<void> {
    for (let attempt = 0; attempt < 3; attempt++) {
      if (!(await this.openCombobox(field))) continue;
      if (!(await this.clickVisibleComboboxItem(page, value))) continue;

      // 校验选中已登记（显示框出现值），未登记视为本次点击被吞掉，重开重试
      const registered = await field
        .locator('input')
        .first()
        .evaluate((el) => !!(el as HTMLInputElement).value)
        .catch(() => true);
      if (registered) {
        // 契约（C4）：选项提交后弹层关闭——等 `[data-open]` popup detach 替代固定 300ms。
        await page
          .locator('[data-slot="combobox-content"][data-open]')
          .first()
          .waitFor({ state: 'detached', timeout: 3_000 })
          .catch(() => {});
        return;
      }
    }
    throw new Error(
      `flux 组合框选择失败: "${value}"（弹层未打开或选项未命中）\n${await this.describeCombobox(field)}`,
    );
  }

  /** 失败诊断：字段根 DOM + 全部选项的可见性/取值快照，快速定位契约漂移。 */
  private async describeCombobox(field: Locator): Promise<string> {
    const page = field.page();
    const html = await field
      .first()
      .evaluate((el) => el.outerHTML.slice(0, 600))
      .catch(() => '(field html unavailable)');
    const items = await page
      .evaluate(() =>
        Array.from(document.querySelectorAll('[data-slot="combobox-item"]')).map((it) => {
          const r = it.getBoundingClientRect();
          return {
            visible: r.width > 0 && r.height > 0,
            value: it.getAttribute('data-value'),
            text: (it.textContent || '').trim().slice(0, 24),
          };
        }),
      )
      .catch(() => []);
    return `field=${html}\nitems=${JSON.stringify(items).slice(0, 800)}`;
  }

  /**
   * 确保字段内的组合框弹层处于展开态。
   *
   * "已展开"判据 = 存在带 `data-open` 的弹层（见 `clickSelectOption` 坑 2）。已展开时直接
   * 返回，避免再点一次触发器把刚打开的弹层 toggle 关掉。
   */
  private async openCombobox(field: Locator): Promise<boolean> {
    const page = field.page();
    const openPopup = page.locator('[data-slot="combobox-content"][data-open]');
    if (await openPopup.count().then((c) => c > 0)) return true;

    for (const sel of [
      '[data-slot="input-group"]',
      '[data-slot="combobox-trigger"]',
      '[role="combobox"]',
    ]) {
      const trigger = field.locator(sel).first();
      if (!(await trigger.count().then((c) => c > 0))) continue;
      await trigger.click().catch(() => {});
      // 连续填多个组合框时，前一弹层的关闭清理可能吞掉首次 toggle
      const opened = await openPopup
        .first()
        .waitFor({ state: 'attached', timeout: 2_000 })
        .then(() => true)
        .catch(() => false);
      if (opened) return true;
    }
    return false;
  }

  /**
   * 在当前打开的弹层内点选一个选项（原生 click）。
   *
   * 先按 `data-open` 把作用域收敛到当前弹层（关闭弹层的残留选项不参与），再按几何尺寸
   * 过滤，最后先按 `data-value` 精确命中、未命中回退按选项文案匹配——字典选项文本常为
   * `value-label` 格式（如 "1-男"），前缀锚定避免 "1" 误命中 "10-..."。
   */
  private async clickVisibleComboboxItem(page: Page, value: string): Promise<boolean> {
    return page.evaluate((val: string) => {
      const openPopup = document.querySelector('[data-slot="combobox-content"][data-open]');
      const scope: ParentNode = openPopup ?? document;
      const live = Array.from(scope.querySelectorAll('[data-slot="combobox-item"]')).filter(
        (it) => {
          const r = it.getBoundingClientRect();
          return r.width > 0 && r.height > 0;
        },
      );

      const byValue = live.find((it) => it.getAttribute('data-value') === val);
      if (byValue) {
        (byValue as HTMLElement).click();
        return true;
      }
      const byText = live.find((it) => {
        const text = (it.textContent || '').trim();
        return text === val || text.startsWith(`${val}-`);
      });
      if (byText) {
        (byText as HTMLElement).click();
        return true;
      }
      return false;
    }, value);
  }

  submitButton(dialog: Locator): Locator {
    return dialog
      .locator('button')
      .filter({ hasText: /确定|确认|保存|Submit|Save|提交/ })
      .first();
  }

  async selectOption(dialog: Locator, fieldLabels: string[], optionTexts: string[]): Promise<void> {
    const page = dialog.page();

    for (let i = 0; i < fieldLabels.length; i++) {
      const field = this.formField(dialog, fieldLabels[i]);
      const optionText = optionTexts[i] ?? optionTexts[optionTexts.length - 1];

      await this.clickSelectOption(page, field, optionText);

      if (i < fieldLabels.length - 1) {
        await page.waitForTimeout(500);
      }
    }
  }

  dateInputByLabel(page: Page, labelText: string): Locator {
    return page.locator(`[aria-label="${labelText}"]`).first();
  }

  // ── 只读字段 ──

  async staticFieldValue(dialog: Locator, fieldName: string): Promise<string> {
    // 契约：字段根 [data-field]，只读视图字段渲染为静态文本
    const field = dialog.locator(`[data-field="${fieldName}"]`).first();
    if (await field.count().then((c) => c > 0)) {
      return ((await field.textContent()) ?? '').trim();
    }
    const legacy = dialog.locator(`#${fieldName}-control`).first();
    if (await legacy.count().then((c) => c > 0)) {
      return ((await legacy.textContent()) ?? '').trim();
    }
    return '';
  }

  // ── Tab 支持 ──

  async switchToTab(scope: Page | Locator, tabLabel: string): Promise<Locator> {
    const s = scope as Locator;
    const page = 'url' in scope ? (scope as Page) : s.page();
    const tabBtn = s.locator('[data-slot="tabs-trigger"]').filter({ hasText: tabLabel }).first();
    await tabBtn.click();
    await page.waitForTimeout(300);
    // Base UI uses `hidden` attribute (not `data-active`) on inactive panels
    return s.locator('[data-slot="tabs-content"]:not([hidden])').first();
  }

  activeTabPanel(scope: Page | Locator): Locator {
    const s = scope as Locator;
    return s.locator('[data-slot="tabs-content"]:not([hidden])').first();
  }

  // ── Sub-Form 支持 ──

  subForm(scope: Page | Locator, fieldName: string): Locator {
    const s = scope as Locator;
    // Flux object-field: find by child label text (case-insensitive)
    return s
      .locator('[data-slot="field-control"].nop-object-field')
      .filter({
        has: s.locator('[data-slot="field-label"]').filter({ hasText: new RegExp(fieldName, 'i') }),
      })
      .first();
  }

  subFormItem(scope: Page | Locator, fieldName: string, index: number): Locator {
    const s = scope as Locator;
    // Flux array-field: find by label, then locate nth array-field-item
    const container = s
      .locator('[data-slot="field-control"].nop-array-field')
      .filter({
        has: s.locator('[data-slot="field-label"]').filter({ hasText: new RegExp(fieldName, 'i') }),
      })
      .first();
    return container.locator('[data-slot="array-field-item"]').nth(index);
  }

  // ── Sub-Table / 嵌套 CRUD ──

  subTable(scope: Page | Locator, index = 0): Locator {
    const s = scope as Locator;
    // Flux nested CRUD: div.nop-crud inside the scope
    return s.locator('div.nop-crud').nth(index);
  }

  // ── 确认对话框 ──

  async confirmDialogAction(page: Page): Promise<void> {
    const alertDialog = page.locator('[data-slot="alert-dialog-content"]').first();
    const dialogSurface = page.locator('[data-slot="dialog-surface"]').first();

    let confirmBtn: Locator;
    let surface: Locator;
    if (await alertDialog.isVisible().catch(() => false)) {
      surface = alertDialog;
      confirmBtn = alertDialog.locator('[data-slot="alert-dialog-action"]').first();
    } else if (await dialogSurface.isVisible().catch(() => false)) {
      surface = dialogSurface;
      confirmBtn = dialogSurface.locator('[data-slot="surface-confirm-submit"]').first();
    } else {
      await page
        .locator('[data-slot="alert-dialog-content"], [data-slot="dialog-surface"]')
        .first()
        .waitFor({ state: 'visible', timeout: 10_000 });
      surface = page
        .locator('[data-slot="alert-dialog-content"], [data-slot="dialog-surface"]')
        .first();
      confirmBtn = page
        .locator('[data-slot="alert-dialog-action"], [data-slot="surface-confirm-submit"]')
        .first();
    }

    await confirmBtn.click();

    // 契约（C4）：完成信号是 detach，不是 hidden（残留窗口内元素可能仍 visible）。
    await surface.waitFor({ state: 'detached', timeout: 10_000 }).catch(() => {});
    await this.waitForOverlaysClosed(page);
  }

  /**
   * 尝试点击确认框：不存在返回 false，存在则点击并等 detach 返回 true。
   *
   * 契约（C4）：先等 `[data-open]` 再点击（替代"点击后验证 + 重试" W4）；detach 为
   * 完成信号。`data-open` 门控消除了"确认框打开瞬间点击落在重渲染窗口被吞"的竞态。
   */
  async tryConfirmDialogAction(page: Page, timeoutMs = 5_000): Promise<boolean> {
    const dialog = page.locator('[data-slot="alert-dialog-content"][data-open]').last();
    const appeared = await dialog
      .waitFor({ state: 'visible', timeout: timeoutMs })
      .then(() => true)
      .catch(() => false);
    if (!appeared) return false;

    const btn = dialog
      .locator('[data-slot="alert-dialog-action"]')
      .last()
      .or(
        dialog
          .getByRole('button')
          .filter({ hasText: /^(确认|确定|OK)$/ })
          .last(),
      );
    await btn.click();
    return dialog
      .waitFor({ state: 'detached', timeout: timeoutMs })
      .then(() => true)
      .catch(() => false);
  }

  // ── Flux 特有方法（不在 EngineAdapter 接口中，供 PO 直接调用） ──

  async datePickerSelect(page: Page, labelText: string, dateStr: string): Promise<void> {
    const field = page.getByLabel(labelText);
    await field.click();

    const inputType = await field.evaluate((el: Element) => el.getAttribute('type'));
    if (inputType === 'date') {
      await field.fill(dateStr);
      return;
    }

    const calendar = page
      .locator('[data-slot="datepicker"], [role="dialog"]')
      .filter({ has: page.getByText(/选择日期|请选择/) })
      .first();

    try {
      await calendar.waitFor({ state: 'visible', timeout: 2000 });
    } catch {
      await field.click();
      try {
        await calendar.waitFor({ state: 'visible', timeout: 2000 });
      } catch {
        await field.fill(dateStr);
        return;
      }
    }

    const parts = dateStr.split('-');
    const targetDay = parseInt(parts[2], 10).toString();
    const dayCell = calendar
      .locator(`[data-date="${dateStr}"], td:has-text("${targetDay}")`)
      .first();
    if (await dayCell.isVisible().catch(() => false)) {
      await dayCell.click();
      return;
    }

    const targetYear = parseInt(parts[0], 10);
    const targetMonth = parseInt(parts[1], 10);
    const nextBtn = calendar.getByRole('button', { name: /next|下一步|›|>/ }).first();
    const prevBtn = calendar.getByRole('button', { name: /prev|上一步|‹|</ }).first();

    for (let attempt = 0; attempt < 12; attempt++) {
      const headerText =
        (await calendar.locator('[data-month], .datepicker-header').first().textContent()) ?? '';
      const yearMatch = headerText.match(/(\d{4})/);
      const monthMatch = headerText.match(/\b(\d{1,2})\b/);
      const shownYear = yearMatch ? parseInt(yearMatch[1], 10) : 0;
      const shownMonth = monthMatch ? parseInt(monthMatch[1], 10) : 0;

      if (shownYear === targetYear && shownMonth === targetMonth) break;
      if (shownYear > targetYear || (shownYear === targetYear && shownMonth > targetMonth)) {
        await prevBtn.click();
      } else {
        await nextBtn.click();
      }
      await page.waitForTimeout(300);
    }

    const finalCell = calendar
      .locator(`[data-date="${dateStr}"], td:has-text("${targetDay}")`)
      .first();
    await finalCell.click();
  }

  async alertDialog(page: Page): Promise<void> {
    const dialog = page.locator('[data-slot="alert-dialog-content"]').first();
    await dialog.waitFor({ state: 'visible', timeout: 3000 });
    const okBtn = dialog.getByRole('button', { name: /确定|确认|OK/ }).first();
    await okBtn.click();
    await dialog.waitFor({ state: 'hidden', timeout: 3000 });
  }
}
