import type { Locator, Page } from '@playwright/test';

export const DEFAULT_LIST_TIMEOUT = 15_000;
export const DEFAULT_DIALOG_TIMEOUT = 15_000;
export const DEFAULT_NAV_TIMEOUT = 30_000;

/** host 为 flux 单引擎；类型保留仅为下游兼容，恒为 'flux'。 */
export type EngineType = 'flux';

export interface EngineAdapter {
  engineName: string;

  // ── 就绪等待契约（plan 593 DOM 契约；替代 networkidle / sleep / 轮询 / force-click） ──
  /** 等待 CRUD 列表加载 settle（`data-load-state` != loading，C2）。 */
  waitForCrudSettled(page: Page, timeoutMs?: number): Promise<void>;
  /** 等待 CRUD 完成一次重新查询（分页/排序/搜索/刷新触发的 settle，C2）。 */
  waitForCrudReload(page: Page, timeoutMs?: number): Promise<void>;
  /** 等待表单 loadAction settle（`data-load-state` != loading，C1）。 */
  waitForFormSettled(scope: Locator, timeoutMs?: number): Promise<void>;
  /** 等待所有弹层关闭残留清空（无打开 popup / 无 modal inert backdrop，C4）。 */
  waitForOverlaysClosed(page: Page, timeoutMs?: number): Promise<void>;
  /** 等待下拉菜单打开（`data-open` 契约，C4）。 */
  waitForMenuOpen(page: Page, timeoutMs?: number): Promise<void>;
  /** 等待指定 `data-slot` 弹层 detach（完成信号，C4）。 */
  waitForOverlayDetached(page: Page, slotSelector: string, timeoutMs?: number): Promise<void>;
  /** 尝试点击确认框并等待其 detach；确认框未出现返回 false（C4）。 */
  tryConfirmDialogAction(page: Page, timeoutMs?: number): Promise<boolean>;

  // CRUD 列表
  crudContainer(page: Page): Locator;
  table(page: Page): Locator;
  rows(page: Page): Locator;
  cellValue(row: Locator, fieldName: string, columnHeaders: string[]): Promise<string>;
  addButton(page: Page): Locator;
  queryButton(page: Page): Locator;
  rowAction(row: Locator, actionNamePattern: RegExp): Promise<void>;

  // CRUD 搜索
  searchField(page: Page, fieldName: string): Locator;
  searchButton(page: Page): Locator;
  refreshButton(page: Page): Locator;

  /**
   * 按 fieldName 定位任意作用域内的字段输入控件（不限 CRUD 查询表单）——
   * 独立表单页（queryForm 等）与弹窗表单共用同一字段定位契约。
   */
  fieldInput(scope: Page | Locator, fieldName: string): Locator;

  /** 把每页条数设为指定值（flux 原生 select） */
  setPageSize(page: Page, size: number): Promise<void>;
  /** 点击列头排序触发器（每次点击切换升/降序） */
  sortByColumn(page: Page, headerText: string): Promise<void>;
  /** 跳到第 n 页（1-based）；目标页不存在或控件不可用时返回 false */
  goToPage(page: Page, n: number): Promise<boolean>;

  // 对话框 / 表单
  dialog(page: Page): Locator;
  drawer(page: Page): Locator;
  formField(dialog: Locator, fieldName: string): Locator;
  setFieldValue(
    dialog: Locator,
    fieldName: string,
    value: string | boolean | number,
  ): Promise<void>;
  submitButton(dialog: Locator): Locator;
  selectOption(dialog: Locator, fieldLabels: string[], optionText: string[]): Promise<void>;
  dateInputByLabel(page: Page, labelText: string): Locator;
  staticFieldValue(dialog: Locator, fieldName: string): Promise<string>;

  // 确认对话框
  confirmDialogAction(page: Page): Promise<void>;

  // ── Tab 支持 ──
  /** 按标签文本切换到指定标签页，返回标签面板的 Locator（作用域上下文） */
  switchToTab(scope: Page | Locator, tabLabel: string): Promise<Locator>;
  /** 获取当前激活的标签面板 Locator */
  activeTabPanel(scope: Page | Locator): Locator;

  // ── Sub-Form 支持（内联子表单 / Combo / ObjectField） ──
  /** 获取指定字段名的子表单容器 Locator */
  subForm(scope: Page | Locator, fieldName: string): Locator;
  /** 获取数组型子表单中指定索引的条目 Locator */
  subFormItem(scope: Page | Locator, fieldName: string, index: number): Locator;

  // ── Sub-Table / 嵌套 CRUD 支持 ──
  /** 获取 scope 范围内第 index 个嵌套 CRUD 表格容器（0 起始） */
  subTable(scope: Page | Locator, index?: number): Locator;
}

export interface CrudPageConfig {
  entityRoute: string;
  entityName?: string;
  domain?: string;
  engine?: EngineAdapter;
  columnHeaders?: string[];
}

export const ENGINE_TYPES: EngineType[] = ['flux'];
