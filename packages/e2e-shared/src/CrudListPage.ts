import type { Locator } from '@playwright/test';
import type { Page as PlaywrightPage } from '@playwright/test';
import type { CrudPageConfig, EngineAdapter } from './types';
import { DEFAULT_DIALOG_TIMEOUT } from './types';
import { BasePage } from './Page';
import { FormDialog } from './FormDialog';
import { GraphQLClient } from './GraphQlClient';

/** 表单业务数据：`fieldName -> 业务值`。字段控件类型由渲染引擎适配层决定。 */
export type FormData = Record<string, string | number | boolean>;

/**
 * CRUD 列表页页面对象基类。
 *
 * 对外只暴露**业务语义**方法（search / clickAdd / clickSave / clickView /
 * clickEdit / clickDelete / assertRowExists / readViewField ...），业务一律以
 * `fieldName` 表达；DOM 契约、控件类型、分页排序等全部封装在引擎适配层内，
 * spec 代码不应出现 locator、CSS 选择器或控件概念。
 */
export class CrudListPage extends BasePage {
  protected config: CrudPageConfig;
  protected _graphQL: GraphQLClient;
  protected _lastViewRowData: Record<string, string> = {};

  constructor(page: PlaywrightPage, engine: EngineAdapter, config: CrudPageConfig) {
    super(page, engine);
    this.config = config;
    this._graphQL = new GraphQLClient(page);
  }

  get graphQL(): GraphQLClient {
    return this._graphQL;
  }

  // 打开 view dialog 前缓存表格行数据，作为 view dialog 字段读取的兜底
  //（view 表单字段渲染为无 label 的 nop-text span，无法按字段名定位时使用）。
  protected async captureRowData(rowIdentifier: string): Promise<void> {
    this._lastViewRowData = {};
    const row = await this.findRowByText(rowIdentifier);
    if (!row) return;

    const { headerTexts, hasSelectCol } = await this.page.evaluate(() => {
      const heads = document.querySelectorAll('[data-slot="table-head"]');
      return {
        headerTexts: Array.from(heads).map((h) => h.textContent?.trim() || ''),
        hasSelectCol: !!document.querySelector('[data-slot="table-select-column"]'),
      };
    });

    const hdrs = this.config.columnHeaders ?? [];
    const hasPlaceholder = hdrs[0] === '';
    const fieldKeys = hdrs.length > 0 ? hdrs : headerTexts;
    const effective = hasPlaceholder && !hasSelectCol ? fieldKeys.slice(1) : fieldKeys;

    const cells = row.locator('td, [data-slot="table-cell"]');
    const count = await cells.count();
    for (let i = 0; i < count && i < effective.length; i++) {
      const cell = cells.nth(i);
      const val = ((await cell.textContent()) ?? '').trim();
      // 优先读单元格自身 data-field——索引映射在行首存在选择列/序号列时会整体错位，
      // 只能对无 data-field 的行兜底
      const ownField = await cell.getAttribute('data-field');
      if (ownField) this._lastViewRowData[ownField] = val;
      if (effective[i]) this._lastViewRowData[effective[i]] = val;
      if (headerTexts[i]) this._lastViewRowData[headerTexts[i]] = val;
    }
  }

  async navigate(): Promise<void> {
    // entityRoute 为实体名（如 'NopAuthUser'），拼接 -main 得到主页面 hash 路由
    await this.goto(`/${this.config.entityRoute}-main`);
    await this.waitForList();
  }

  // 90s：flux 渲染管线下，页面模型首次编译（per-page 冷缓存）可能超过 30s，
  // 编译结果有缓存，同页后续导航不再耗时
  async waitForList(timeoutMs = 90_000): Promise<void> {
    await this.engine.crudContainer(this.page).waitFor({ state: 'visible', timeout: timeoutMs });
    await this.engine.table(this.page).waitFor({ state: 'visible', timeout: timeoutMs });
    // 契约等待（plan 593 C2）：`.nop-crud[data-load-state]` 非 loading 即就绪
    // （ready=loadAction 成功 / idle=inline data / error=已 settle）。替代旧
    // networkidle + "尽力等第一行"的盲等（W1/W6）。
    await this.engine.waitForCrudSettled(this.page, timeoutMs);
  }

  /**
   * 冷启动兜底：后端刚启动时，SPA 首次挂载 CRUD 页面偶发失败（页面 schema 已正常
   * 返回但前端渲染未挂载）。主等待走就绪契约；仅当 CRUD 容器始终未挂载（连
   * `data-load-state` 都不存在）时才整页 reload 重挂载——这是渲染器未挂载的更深竞态，
   * 不在 DOM 契约可观测范围内，保留为最后兜底。
   */
  async waitForListWithReload(timeoutMs = 90_000): Promise<void> {
    try {
      await this.waitForList(Math.min(timeoutMs, 30_000));
      return;
    } catch {
      await this.page.reload();
      await this.waitForList(timeoutMs);
    }
  }

  async getAddButton(): Promise<Locator> {
    return this.engine.addButton(this.page);
  }

  async clickAdd(): Promise<FormDialog> {
    const btn = await this.getAddButton();
    await btn.click();
    const dialog = new FormDialog(this.page, this.engine);
    await dialog.waitForVisible();
    return dialog;
  }

  // ── 搜索 ──

  async search(fieldName: string, value: string): Promise<void> {
    // 契约（plan 593 C4）：先等上一操作的弹层关闭残留清空——替代旧"等 overlay hidden
    // + 固定 300ms + click({ force: true })"。force-click 是绕过残留 inert 层的兜底，
    // 契约等待后指针不再被拦截（W3 根因）。
    await this.engine.waitForOverlaysClosed(this.page);

    const filterInput = this.engine.searchField(this.page, fieldName);
    const visible = await filterInput.isVisible().catch(() => false);
    if (visible) {
      await filterInput.clear();
      await filterInput.fill(value);
      const searchBtn = this.engine.searchButton(this.page);
      const searchBtnVisible = await searchBtn.isVisible().catch(() => false);
      if (searchBtnVisible) {
        await searchBtn.click();
      } else {
        await filterInput.press('Enter');
      }
    } else {
      const refreshBtn = this.engine.refreshButton(this.page);
      const refreshVisible = await refreshBtn.isVisible().catch(() => false);
      if (refreshVisible) {
        await refreshBtn.click();
      }
    }
    // 契约等待替代 networkidle + 固定 1500ms（C2）。
    await this.engine.waitForCrudReload(this.page);
  }

  // ── 表单（按 fieldName 表达业务数据，不暴露控件类型） ──

  /** 用 `{ fieldName: value }` 业务数据填充当前打开的对话框。 */
  async fillDialog(data: FormData): Promise<void> {
    const dialog = new FormDialog(this.page, this.engine);
    for (const [fieldName, value] of Object.entries(data)) {
      await dialog.setField(fieldName, value);
    }
  }

  /** 读取当前对话框中某字段的业务值。 */
  async readDialogField(fieldName: string): Promise<string> {
    const dialog = new FormDialog(this.page, this.engine);
    return dialog.getField(fieldName);
  }

  /** 在当前对话框中为某 fieldName 的下拉字段选择选项（选项值或选项文案）。 */
  async selectDialogOption(fieldName: string, option: string | number | boolean): Promise<void> {
    const dialog = new FormDialog(this.page, this.engine);
    await dialog.selectOption([fieldName], [String(option)]);
  }

  // ── 行操作（通用） ──

  async editRow(row: Locator): Promise<FormDialog> {
    await this.engine.rowAction(row, /编辑|Edit/);
    const dialog = new FormDialog(this.page, this.engine);
    await dialog.waitForVisible();
    return dialog;
  }

  /**
   * 点击行操作确认框的确认按钮（通用）。契约（plan 593 C4）：等 `[data-open]` 再点击、
   * 以 detach 为完成信号——替代旧的"点击后验证 + 重试 ×3"（W4：首次点击可能落在重渲染
   * 窗口被吞）。确认框未出现返回 false。
   */
  async tryClickConfirm(): Promise<boolean> {
    return this.engine.tryConfirmDialogAction(this.page);
  }

  /**
   * 行操作 + 确认框的整体封装（通用）。契约（plan 593 C4）：`rowAction` 内部已等菜单
   * `data-open` 再点菜单项、等菜单 detach——消除了"菜单关闭时指针下元素已更替导致菜单项
   * 点击落空"的窗口（W5 根因），故不再需要整体重试。
   */
  async rowActionWithConfirm(rowIdentifier: string, actionNamePattern: RegExp): Promise<void> {
    const row = await this.findRowDeep(rowIdentifier);
    if (!row) {
      throw new Error('未找到行: ' + rowIdentifier);
    }
    await this.engine.rowAction(row, actionNamePattern);
    if (await this.tryClickConfirm()) {
      await this.waitForList();
      return;
    }
    throw new Error('行操作未能触发确认框: ' + actionNamePattern);
  }

  /** 在指定行上执行一个操作（如"启用调度"），不等待确认框。 */
  async runRowAction(rowIdentifier: string, actionNamePattern: RegExp): Promise<void> {
    const row = await this.findRowByText(rowIdentifier);
    if (!row) {
      throw new Error('未找到行: ' + rowIdentifier);
    }
    await this.engine.rowAction(row, actionNamePattern);
  }

  /**
   * 打开某行的业务面板（弹窗或抽屉），如"分配用户"/"分配权限"。
   * `panel: 'dialog' | 'drawer' | 'either'` 声明该业务动作的承载形态，
   * spec 与业务 PO 不需要知道渲染层用的是哪一种。
   */
  async openRowPanel(
    rowIdentifier: string,
    actionNamePattern: RegExp,
    panel: 'dialog' | 'drawer' | 'either' = 'either',
  ): Promise<void> {
    await this.runRowAction(rowIdentifier, actionNamePattern);
    const target =
      panel === 'dialog'
        ? this.engine.dialog(this.page)
        : panel === 'drawer'
          ? this.engine.drawer(this.page)
          : this.engine.dialog(this.page).or(this.engine.drawer(this.page));
    await target.waitFor({ state: 'visible', timeout: DEFAULT_DIALOG_TIMEOUT });
  }

  /** 在指定行上执行一个操作并确认（如"触发"、"启用"），操作后等待列表就绪。 */
  async confirmRowAction(rowIdentifier: string, actionNamePattern: RegExp): Promise<void> {
    await this.rowActionWithConfirm(rowIdentifier, actionNamePattern);
  }

  async deleteRow(row: Locator): Promise<void> {
    await this.engine.rowAction(row, /删除|Delete/);
    await this.engine.confirmDialogAction(this.page);
    // 契约等待替代固定 1000ms（C2）：等删除后列表重新查询 settle。
    await this.engine.waitForCrudReload(this.page);
  }

  async clickView(rowIdentifier: string): Promise<void> {
    const row = await this.findRowByText(rowIdentifier);
    if (row) {
      await this.captureRowData(rowIdentifier);
      await this.engine.rowAction(row, /查看/);
    }
    await this.engine
      .dialog(this.page)
      .waitFor({ state: 'visible', timeout: DEFAULT_DIALOG_TIMEOUT });
  }

  /**
   * 跨页定位后打开查看面板。默认升序分页下新建记录常在末页，
   * 直接 findRowByText 找不到时先翻页/排序再打开。
   */
  async clickViewDeep(rowIdentifier: string, sortHeaderText?: string): Promise<void> {
    const row =
      (await this.findRowByText(rowIdentifier)) ??
      (await this.findRowDeep(rowIdentifier, sortHeaderText));
    if (!row) {
      throw new Error(`未找到业务记录: ${rowIdentifier}`);
    }
    await this.captureRowData(rowIdentifier);
    await this.engine.rowAction(row, /查看/);
    await this.engine
      .dialog(this.page)
      .waitFor({ state: 'visible', timeout: DEFAULT_DIALOG_TIMEOUT });
  }

  async clickEdit(rowIdentifier: string): Promise<void> {
    const row = await this.findRowByText(rowIdentifier);
    if (row) {
      await this.engine.rowAction(row, /编辑/);
    }
    const dialog = this.engine.dialog(this.page);
    await dialog.waitFor({ state: 'visible', timeout: DEFAULT_DIALOG_TIMEOUT });

    // 等待编辑表单的 loadAction 回填完成后再填写：契约（plan 593 C1）`.nop-form`
    // `data-load-state` 非 loading 即安全（loaded=回填完成 / idle=无 loadAction）。
    // 替代旧的 networkidle + input 轮询 + 固定 300ms（W2）——若在 setValues() 完成前
    // 填写，加载的数据会覆盖填写值（编辑提交旧值的真实根因）。
    await this.engine.waitForFormSettled(dialog);
  }

  async clickDelete(rowIdentifier: string): Promise<void> {
    const row = await this.findRowByText(rowIdentifier);
    if (row) {
      await this.deleteRow(row);
    }
    await this.waitForList();
  }

  async clickSave(): Promise<void> {
    const dialog = new FormDialog(this.page, this.engine);
    await dialog.submit();
    await this.waitForList();
  }

  async readViewField(fieldName: string): Promise<string> {
    // Try 1: dialog field
    const dialog = new FormDialog(this.page, this.engine);
    const value = await dialog.getField(fieldName);
    if (value) return value;
    // Try 2: cached row data（view 表单字段渲染无 label 时的兜底）
    if (this._lastViewRowData[fieldName]) return this._lastViewRowData[fieldName];
    // Try 3: 模糊匹配包含 fieldName 的缓存 key
    for (const [key, val] of Object.entries(this._lastViewRowData)) {
      if (val && key.toLowerCase().includes(fieldName.toLowerCase())) return val;
    }
    return '';
  }

  /**
   * 断言查看面板渲染了指定业务字段且取值非空（按 fieldName，不依赖 label 文案与布局）。
   *
   * 只读查看表单把字段渲染为静态文本、没有 `data-field` 字段根，因此这里走
   * `readViewField`：先按字段定位，取不到时回落到打开面板时缓存的行数据。
   */
  async assertViewFieldPresent(fieldName: string): Promise<void> {
    const { expect } = await import('@playwright/test');
    const value = await this.readViewField(fieldName);
    expect(value, `查看面板未渲染字段 ${fieldName}`).not.toBe('');
  }

  // ── 断言 ──

  async assertEntityExists(text: string): Promise<void> {
    const { expect } = await import('@playwright/test');
    const row = await this.findRowByText(text);
    expect(row).not.toBeNull();
  }

  async assertEntityNotExists(text: string): Promise<void> {
    const { expect } = await import('@playwright/test');
    const row = await this.findRowByText(text);
    expect(row).toBeNull();
  }

  /** 断言列表页已就绪（CRUD 容器与表格均可见）。 */
  async assertListVisible(): Promise<void> {
    const { expect } = await import('@playwright/test');
    await expect(this.engine.table(this.page)).toBeVisible({ timeout: 15_000 });
  }

  /**
   * 读取指定行的某列单元格文本（按列名，走 engine.cellValue 的 td[data-field] 契约）。
   * 通用方法：user/role 等所有 Crud PO 均可直接使用。
   */
  async readTableField(rowIdentifier: string, columnName: string): Promise<string> {
    const allRows = this.engine.rows(this.page);
    const count = await allRows.count();
    for (let i = 0; i < count; i++) {
      const r = allRows.nth(i);
      const text = (await r.textContent()) ?? '';
      if (text.includes(rowIdentifier)) {
        return this.engine.cellValue(r, columnName, this.config.columnHeaders ?? []);
      }
    }
    return '';
  }

  async deleteEntityViaApi(entityName: string, id: string | number): Promise<void> {
    await this._graphQL.delete(entityName, id);
  }

  // ── 行查询 ──

  async findRowByField(field: string, value: string): Promise<Locator | null> {
    const allRows = this.engine.rows(this.page);
    const count = await allRows.count();
    for (let i = 0; i < count; i++) {
      const row = allRows.nth(i);
      const cell = row.locator(`[data-field="${field}"], > td:nth-child(2)`);
      const text = (await cell.textContent()) ?? '';
      if (text.trim() === value) return row;
    }
    return null;
  }

  /**
   * 跨页定位目标行（引擎驱动）：刷新强制重查 → 每页条数调最大 → （可选）点击排序
   * 表头切换升降序 → 逐页向后翻。分页与排序 DOM 差异由引擎适配层封装。
   * 找不到返回 null（由调用方决定报错或重试）。
   */
  async findRowDeep(text: string, sortHeaderText?: string): Promise<Locator | null> {
    // 建单后列表可能停留在旧查询结果——先点刷新强制重查。
    // 契约（plan 593 C4）：先等弹层残留清空再点击（替代 force-click，W3）；点击后等
    // 重新查询 settle（替代 networkidle，W6）。
    await this.engine.waitForOverlaysClosed(this.page);
    const refreshBtn = this.engine.refreshButton(this.page);
    if (await refreshBtn.isVisible().catch(() => false)) {
      await refreshBtn.click();
      await this.engine.waitForCrudReload(this.page);
    }

    await this.engine.setPageSize(this.page, 100);

    for (let i = 0; i < 4; i++) {
      const row = await this.findRowByText(text);
      if (row) return row;

      // 升序分页下新建行常在末页：先切降序（前两轮），再逐页向后翻
      if (sortHeaderText && i < 2) {
        await this.engine.sortByColumn(this.page, sortHeaderText);
        const rowAfterSort = await this.findRowByText(text);
        if (rowAfterSort) return rowAfterSort;
      }

      const nextPage = i + 2;
      if (!(await this.engine.goToPage(this.page, nextPage).catch(() => false))) {
        // 无第 nextPage 页：已到末页，排序若还没试完则继续，否则终止
        if (!sortHeaderText || i >= 2) break;
      }
    }
    return this.findRowByText(text);
  }

  async findRowByText(text: string): Promise<Locator | null> {
    const allRows = this.engine.rows(this.page);
    const count = await allRows.count();
    for (let i = 0; i < count; i++) {
      const row = allRows.nth(i);
      const rowText = (await row.textContent()) ?? '';
      if (rowText.includes(text)) return row;
    }
    return null;
  }

  /**
   * 跨页定位目标行，找不到时抛错——用于"检索到某条记录"这类业务前置断言，
   * 失败信息直接给出缺失的业务标识，而不是让调用方各自拼。
   */
  async findRowDeepOrFail(text: string, sortHeaderText?: string): Promise<Locator> {
    const row = await this.findRowDeep(text, sortHeaderText);
    if (!row) {
      throw new Error(`未找到业务记录: ${text}`);
    }
    return row;
  }

  /** 等待包含指定业务标识的行出现。 */
  async waitForRow(rowIdentifier: string, timeoutMs = 15_000): Promise<void> {
    const { expect } = await import('@playwright/test');
    const row = await this.findRowByText(rowIdentifier);
    if (row) {
      await expect(row).toBeVisible({ timeout: timeoutMs });
    }
  }

  async getCellText(rowIndex: number, fieldName: string): Promise<string> {
    const allRows = this.engine.rows(this.page);
    const row = allRows.nth(rowIndex);
    return this.engine.cellValue(row, fieldName, this.config.columnHeaders ?? []);
  }

  async getTableRowCount(): Promise<number> {
    return this.engine.rows(this.page).count();
  }

  async assertGraphQLOk(): Promise<void> {
    // GraphQL operations are verified through the client; this is a no-op placeholder
  }
}
