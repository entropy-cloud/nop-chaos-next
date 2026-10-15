import type { Locator, Page } from '@playwright/test';
import { FluxReadinessBase } from './fluxReadiness';

/**
 * CRUD container / table / search / pagination / sort operations for the flux
 * adapter. Split out of `FluxAdapter.ts` to keep each module within the repo's
 * size limit; inherits the readiness-contract waits from `FluxReadinessBase`.
 */
export abstract class FluxTableOpsBase extends FluxReadinessBase {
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
}
