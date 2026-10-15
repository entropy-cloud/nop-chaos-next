import type { Locator, Page } from '@playwright/test';
import type { EngineAdapter } from './types';
import { FluxTableOpsBase } from './fluxTableOps';

export class FluxAdapter extends FluxTableOpsBase implements EngineAdapter {
  engineName = 'flux';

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
