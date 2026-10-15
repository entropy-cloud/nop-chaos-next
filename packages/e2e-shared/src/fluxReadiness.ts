import type { Locator, Page } from '@playwright/test';
import { DEFAULT_DIALOG_TIMEOUT, DEFAULT_LIST_TIMEOUT } from './types';

/**
 * Readiness-contract waits shared by the flux adapter layers.
 *
 * Split out of `FluxAdapter.ts` to keep each module within the repo's size limit.
 * Truth source: nop-chaos-flux plan 593's four contract tests — see the note in
 * the original adapter for the C1–C5 mapping.
 */
export abstract class FluxReadinessBase {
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
}
