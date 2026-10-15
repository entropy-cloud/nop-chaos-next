# @nop-chaos/e2e-shared

Cross-project E2E test infrastructure for Nop platform. **flux 单引擎**。

## Usage

```typescript
import { test, CrudListPage, LoginPage } from '@nop-chaos/e2e-shared';

// Use custom fixture with engine injection
test('my test', async ({ page, engine }) => {
  await login(page, { username: 'nop', password: '123' });

  const crudPage = new CrudListPage(page, engine, {
    entityRoute: 'NopAuthUser',
    columnHeaders: ['username', 'email'],
  });
  await crudPage.navigate();

  // 表单一律按 fieldName 表达业务数据，不暴露控件类型
  await crudPage.clickAdd();
  await crudPage.fillDialog({ userName: 'u1', nickName: 'nick' });
  await crudPage.clickSave();
});
```

## 设计约束：测试代码只写业务意图

`spec` 中不得出现 DOM 选择器、控件类型、引擎分支。所有定位、表单填充、等待与重试
都收口在页面对象与引擎适配层，业务一律以 `fieldName` 表达。

| 层                                                       | 职责                                             |
| -------------------------------------------------------- | ------------------------------------------------ |
| `spec`                                                   | 业务意图：业务方法 + `fieldName` + 业务数据      |
| `CrudListPage` / `BasePage` / `FormDialog` / `LoginPage` | 业务语义 API 与页面级编排                        |
| `FluxAdapter`（`EngineAdapter` 实现）                    | flux DOM 契约、组合框/分页/排序交互              |
| `hashRoute`                                              | 确定性 hash 导航（赋值 + 生效校验 + 防回弹重试） |

## 模块

| 模块                 | 说明                                                              |
| -------------------- | ----------------------------------------------------------------- |
| `types.ts`           | `EngineAdapter` 契约（flux 单实现）、`CrudPageConfig`、`FormData` |
| `engine.ts`          | `getEngine()` / `getEngineType()` / `resetEngine()`               |
| `FluxAdapter.ts`     | flux DOM 定位器与交互实现                                         |
| `Page.ts`            | `BasePage`：hash 导航 + 按 fieldName 定位字段                     |
| `CrudListPage.ts`    | CRUD 列表页对象（检索/表单/行操作/断言）                          |
| `FormDialog.ts`      | 弹窗表单封装                                                      |
| `LoginPage.ts`       | 登录页对象                                                        |
| `hashRoute.ts`       | hash 导航原语（`gotoHash` / `tryGotoHash`）                       |
| `Navigation.ts`      | `login` / `navigateTo` / `openMenuRoute` / `forceLocale`          |
| `RpcClient.ts`       | `loginRpc` / `rpc`（`/r/` 直发 REST 信封）                        |
| `GraphQlClient.ts`   | GraphQL 数据准备辅助                                              |
| `debug.ts`           | 页面结构 dump / 诊断报告                                          |
| `MockAuthAdapter.ts` | 无后端 mock 模式下的登录与菜单桩                                  |

## 下游同步

```bash
bash scripts/sync-e2e-shared.sh <target-e2e-shared-dir>
```

把 `src/` 整体复制到下游（vendored source），并写入版本标记文件。脚本**不会**向目标
`package.json` 写入指向本仓库的 `file:` 依赖——src 已完整复制，该依赖只会把下游
lockfile 绑定到本机绝对路径。

下游项目自己的 `spec` / `page-objects` / `playwright.config.ts` 不会被覆盖。

See `docs/testing/01-e2e-developer-guide.md` for the full guide.
