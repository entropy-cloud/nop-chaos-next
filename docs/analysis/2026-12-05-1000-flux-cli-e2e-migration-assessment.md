# flux CLI / flux debugger E2E 迁移评估

> 类型：timeliness（analysis）。调查日期：2026-12-05。
> 用途：为 `docs/plans/e2e-upgrade/2026-12-05-1000-flux-cli-e2e-migration-plan.md` 提供事实基础与取舍记录。
> 本文只记录调查结果和决策理由，不代表任何迁移代码已经落地或任何测试已经跑绿。

## 1. 结论

上游 `nop-chaos-flux` 在 E4（2026-11-26）已经把 E2E 从 Playwright 整体迁移到自研 `flux-test` 运行器，并删除了 `@playwright/test`、`playwright.config.ts` 与 `test:e2e*` 脚本。本仓库仍处在旧世界：Playwright + `e2e-shared` `FluxAdapter` + 宿主自研的 `window.__fluxDebug`。

因此本次升级不是“换一个 tarball 然后继续跑 Playwright”，而是三条同时替换：

1. **运行器**：Playwright → `flux-test` CLI（`*.flux-spec.ts`，页内 `ft` driver）。
2. **调试/断言**：`__fluxDebug` + `dumpFluxDebug` → `__NOP_DEBUGGER_API__` 内核白盒 API + `ft.expect.cid(...)` 语义断言。
3. **工程面**：Playwright fixtures / route mock / config / reporter / CI → flux-test 的 gateway/intercept、Console、`--reporter`、`--runs-dir`。

用户裁定（2026-12-05）：**范围 = 全部 39 个 spec，策略 = 直接替换（最终状态不保留 Playwright），本次产出 = 讨论/计划文档**。

打包目标进一步裁定（2026-12-05）：

- **debugger 必须随产物进 `dist`，并随 `dist` 一起复制到 nop-entropy；存在性是硬性要求，不可省略。**
- **debugger 与 integration test support 都打包进 nop-entropy；是否启用由运行时参数控制，不是“不打包”。**
- **integration test support 必须单独打包成独立 JAR：它可能依赖打包后的 flux engine，但自身不必在运行时启用，因此不得并入主 nop-web-site JAR。**

本节“是否启用”只决定运行时默认行为，不改变“产物必须存在于 dist / 复制到 nop-entropy”这一打包要求。

## 2. 当前仓库基线（已实测于文件系统，未执行测试）

- `apps/main/package.json:23` 消费 `file:../../libs/nop-chaos-flux-mobile-2.tgz`（2026-10-30），不是文档里写的 `nop-chaos-flux-0.1.0.tgz`。
- `playwright.config.ts` 默认 baseURL `http://127.0.0.1:4175`，`mock` / `flux-prototype` / `extension-demo` 三种 `PLAYWRIGHT_APP_MODE`；`tests/e2e/` 共 39 个 `.spec.ts`，其中 16 个 `flux-*.spec.ts`。
- `packages/e2e-shared/src/engine.ts` 恒返回 `FluxAdapter`；`FluxAdapter.ts` / `fluxReadiness.ts` 的 selector 与 C1–C5 就绪契约绑定消费的 tarball 版本；tarball 过期会让契约等待退化为超时（`docs/testing/06-flux-e2e-adapter-design.md:171`）。
- 宿主调试通道 `apps/main/src/flux/fluxDebug.ts` 记录 `phase: 'request' | 'response' | 'error' | 'notify' | 'diagnostic'` 到 `window.__fluxDebug`（环形 200 条）；`phase: 'diagnostic'` 由 `apps/main/src/flux/adapter.ts` 的 `reportSchemaDiagnostic` 写入，不受调试开关限制。`tests/e2e/flux-schema-diagnostics.spec.ts` 用 `enableFluxStrictValidation` + `assertNoFluxSchemaDiagnostics` 冻结了这条通道。
- 当前 `mobile-2` tarball 内含 `data-cid` marker（114 处命中），但**不含任何 debugger 内核代码**（`__NOP_DEBUGGER_API__` / `installNopDebuggerWindowFlag` 均无命中）。
- 刷新脚本仍硬编码旧包：`scripts/repack-flux-and-refresh.sh`、`scripts/refresh-libs-deps.sh`、`tools/pack-sdks.mjs` 指向 `nop-chaos-flux-0.1.0.tgz`。现在直接执行 `pnpm refresh:flux` 会把 app 从 `mobile-2` 降级。
- **真实复制目标已确认**：本仓库 `pnpm site` = `pnpm build` + `scripts/sync-site.sh`，把 `apps/main/dist` 复制到 `../nop-entropy/nop-frontend-support/nop-web-site/src/main/resources/META-INF/resources/`，JS/CSS>3KB gzip，最终打进 **`nop-web-site` JAR**；同 `sync-site.sh` 有 guard 拒绝把 mock/e2e 构建复制进去。`pnpm pack:sdk` 另产 `dist/sdks/*.tgz`（shared/theme-tokens/tailwind-preset/ui/extension-dev，**不含 debugger 或 flux-test**）。
- **nop-entropy 侧已有“单独 JAR 不启用”先例**：`nop-frontend-support` 下 `nop-web-site`、`nop-web-site-legacy`、`nop-web-amis-editor`（仅 `src/main/resources/META-INF`）、`nop-web-page` 是各自独立 JAR；`nop-dev-tools/nop-xlang-debugger` 是独立 Maven 模块。nop-entropy **没有独立 Maven flux engine JAR**；flux engine 随 `nop-web-site` JAR 的静态资源 + `@nop-chaos/flux` npm bundle 落地。
- **运行时参数已有先例**：nop-entropy `nop.debug`（`ApiConfigs.java:41`）、`nop.web.render-mode=flux`（`WebConfigs.java:56`）、`<if-property name="nop.debug"/>`、`__FLUX_DEVTOOLS__`、`exposeAutomationApi`；本仓库 `window.__FLUX_DEBUG__` / `__FLUX_STRICT_VALIDATION__`。打包与启用是两个正交维度。

## 3. 上游最新版契约

### 3.1 运行器

- 唯一 npm `bin`：`@nop-chaos/flux-test-server` → `flux-test`，入口 `packages/flux-test-server/dist/cli.js`。根脚本 `pnpm test:flux -- --spec <file> | -- --dir tests/e2e/flux`。
- CLI 无 `run` 子命令；上游 `AGENTS.md:37` 的 `flux-test run <spec>` 写法无效，正确写法是 `flux-test --spec <file>`。默认 `--base-url http://127.0.0.1:4175`，与本仓库 Playwright 默认端口一致。
- spec 形如 `default async function (ft: FtGlobal)`，文件名 `*.flux-spec.ts`；CLI 默认递归发现 `tests/e2e/flux/`。
- reporter：`list|json|junit|github|html`，可逗号组合（`list,junit=./report.xml,html=<dir>`）；Console 在 `/__flux_test__`；历史/flake 用 `--runs-dir`、`--branch`、`--flake-summary`。
- 并发参数：`--workers N`、`--shard i/n`、`--retries N`、`--serial`、`--fail-fast`、`--reuse-browser`；`daemon status|stop`。
- **runner 不启动 dev server**：假定应用已在 4175 运行。本仓库需要自己的启动包装脚本或脚本化前置命令。

### 3.2 页内 driver 与调试内核

- `@nop-chaos/flux-test-driver` 提供 `installFt()`，把 `window.__FLUX_FT__` 绑定到页面已有的 `window.__NOP_DEBUGGER_API__`；缺内核时 `ft` 抛 `kernel-not-attached`。
- `ft` API：`goto/reload/byCid/evalNode/dispatch/waitFor/scope/snapshotAt/evaluate/screenshot/expect/expectWeb/expectBatch/test/locator/getByTestId/getByText/getByRole/keyboard/mouse/touchscreen/clock/axe/errors/kernel`。
- `ft.expect.cid(id).visible()/rendered()/meta()/prop()` 通过 `data-cid` / `data-testid` 定位元素，再经内核 `inspectByElement` / `inspectByCid` 读取语义快照。
- 内核 API（`packages/nop-debugger/src/automation.ts`）：`getSnapshot`、`queryEvents`、`getLatestError(s)`、`getRecentFailures`、`getLatestFailedRequest`、`getLatestFailedAction`、`getNodeDiagnostics`、`getInteractionTrace`、`createDiagnosticReport`、`exportSession`、`waitForEvent`、`why`、`evaluateNodeExpression` 等。
- 生产 bundle 默认 tree-shake debugger：`__FLUX_DEVTOOLS__` 仅在 `apps/playground/vite.config.ts` 的 dev 模式为 `true`，生产为 `false`。因此宿主必须显式引入并开启内核（参照 playground `App.tsx:83-99` 的 `createNopDebugger({ id, exposeAutomationApi: true })` + `installNopDebuggerWindowFlag`）。
- `@nop-chaos/nop-debugger`、`@nop-chaos/flux-test-driver`、`@nop-chaos/flux-test-server` 均为 `private: true`、版本 `0.1.0`，**不在 `@nop-chaos/flux` tarball 中**（tarball 只含 `@nop-chaos/flux` 自身 `dist`）。这是宿主集成必须先解决的分发问题。**当前事实 ≠ 目标状态**：用户已裁定目标必须把 debugger 与 test support 打包进 dist 并复制到 nop-entropy（test support 单独 JAR），运行时参数控制启用；不以“当前不在 bundle”作为最终结论。
- “生产 tree-shake”是**当前**行为，不是目标裁定；目标要求**打包产物必须存在**，只是运行时默认不启用。

### 3.3 测试写法映射（权威：`../nop-chaos-flux/docs/references/e2e-migration-handbook.md`）

| Playwright                                        | flux-test                                    | 迁移注意                                                                          |
| ------------------------------------------------- | -------------------------------------------- | --------------------------------------------------------------------------------- |
| `page.goto`                                       | `ft.goto`                                    | 同 URL hash 跳转是 no-op，需 `/#/` bounce                                         |
| `page.getByTestId` / `locator`                    | `ft.getByTestId` / `ft.locator`              | **禁止链式** `.nth().locator()`，用扁平 CSS + `.nth(i)`                           |
| `page.evaluate`                                   | 优先内核白盒 API，否则 `ft.evaluate`         | 逐 site 登记债务                                                                  |
| `page.waitFor` / `networkidle` / `waitForTimeout` | `ft.waitFor({ type: 'stability' })` + settle | 不用盲等                                                                          |
| `page.screenshot`                                 | `ft.screenshot`                              | 视觉走 hash 断言                                                                  |
| `test.use({ timezoneId })`                        | `ft.setTimezone(id)`                         | —                                                                                 |
| `page.clock.setFixedTime`                         | `ft.clock.setFixedTime(ms)` / `restore()`    | —                                                                                 |
| `locator.setInputFiles`                           | `ft.setInputFiles(selector, files)`          | —                                                                                 |
| `@axe-core/playwright`                            | `ft.axe.run({ withTags                       | withRules                                                                         | rules })` | —   |
| `addInitScript`                                   | `ft.addInitScript`                           | factory-time hooks 需 seed + bounce 重挂载                                        |
| Playwright fixtures（`page` / `engine`）          | 无等价物                                     | console error 门禁需用 `ft.errors()` + 内核 `queryEvents({ kind: 'error' })` 重建 |
| `page.route(...)`                                 | 无直接等价 API                               | 用宿主 mock 层 / gateway intercept / `ft.addInitScript` 三种方案择一              |

## 4. 迁移面与代价

| 面         | 本仓库现状                                                  | 替换目标                                                             | 主要风险                                                      |
| ---------- | ----------------------------------------------------------- | -------------------------------------------------------------------- | ------------------------------------------------------------- |
| 运行器     | `pnpm test:e2e`、3 个模式配置、Playwright webServer 自启    | `pnpm test:flux` + 4175 启动包装                                     | runner 不自启 dev server；CI 编排需重写                       |
| spec       | 39 个 `.spec.ts`，大量 `getByRole/locator/fill`             | `*.flux-spec.ts`，`ft` API + 语义断言                                | 链式 locator 禁用；`page.route` mock 无直译；hash bounce 语义 |
| 调试       | `window.__fluxDebug` 环形缓冲 + `dumpFluxDebug`             | 内核 `getLatestFailedRequest` / `queryEvents` / `getNodeDiagnostics` | 内核未暴露前 driver 直接 `kernel-not-attached`                |
| 断言门禁   | `assertNoFluxSchemaDiagnostics`（宿主 diagnostic 通道）     | `ft.expect.cid(...)` + 内核诊断                                      | 需确认内核诊断覆盖 `phase:'diagnostic'` 后再撤旧门禁          |
| 选择器契约 | `FluxAdapter` 集中 selector，上游契约测试冻结               | `data-cid`/`data-testid` 语义锚 + 少量真实输入句柄                   | `data-cid` 数值稳定性需试点验证；上游有永久白名单分类         |
| 下游       | `e2e-shared` 单向 vendored 到 nop-entropy-e2e / nop-app-erp | 本仓库退出 Playwright；下游仍用旧副本                                | 下游协调属于各自 scope，不能在本仓库代做                      |

## 5. 决策与理由

1. **范围 = 全部 39 个 spec，最终不保留 Playwright**。用户裁定；避免两套运行器长期分叉。代价是非 flux 页面（登录、flow-editor、布局、i18n、extension）也要改写成 `ft` 写法。
2. **debugger + integration test support 必须打包进 nop-entropy，启用与打包分离**。理由：用户明确要求产物必须存在于 `dist` 并复制到 nop-entropy；上游当前默认 tree-shake 是“未配置时不启用”而非“不打包”。**打包（必须存在）与启用（运行时参数控制）是正交维度**——无论默认是否启用，产物都必须落进 dist/JAR。debugger 进 `dist` + 必须复制到 nop-entropy + 运行时参数启用；integration test support 单独成一个 JAR，**放到 `nop-entropy/nop-frontend-support` 下**，不并入主 `nop-web-site`，因为它可能依赖打包后的 flux engine，但自身不必在运行时启用。启用开关用运行时参数（既有 `nop.debug`/`__FLUX_DEVTOOLS__`/`exposeAutomationApi` 风格），而非构建期删除代码。**打包/拆分逻辑完全由 `nop-chaos-next` 控制，本项目自己补打包链，不要求改 `nop-chaos-flux`；上游只做最小组织（保持可构建/产 `dist`/能产原始包）**。**flux debugger 也从 `nop-web-site` 剥离为单独 artifact/JAR `nop-frontend-support/nop-flux-debugger`（已定案）**；仍必须存在于 `apps/main/dist` + 复制到 nop-entropy + 运行时参数启用；与 test-support 一样不并入 `nop-web-site`。
3. **旧 `__fluxDebug` 先桥接、后移除**。理由：`assertNoFluxSchemaDiagnostics` 是当前唯一冻结编译期 schema 诊断的门禁；在内核诊断能力经试点验证能读同一信息前删除会造成门禁空窗。**桥接方向与已知限制**：`__fluxDebug` 始终保留；新增 `fluxDebugSink` 注册表在 `recordFluxDebug`/`recordFluxDiagnostic` 时通知 consumer；但实测 `nop-debugger` controller **无公开 kernel-event emit API**，内核事件靠 `controller.plugin`/`decorateEnv`/`onActionError` 喂入；`__fluxDebug`→内核事件一一转发不能假设；内核是否覆盖 `phase:'diagnostic'` schema 诊断需在 Phase 2 单测验证。未验证前不移除旧门禁。
4. **motion 顺序：先接通内核 → 再试点 3 个 spec → 再全量迁移 → 最后删 Playwright**。理由：`ft` 的 kernel-not-attached 是硬门槛；先跑通试点可把 mock/hash/bounce 风险限定在 3 个 spec 内。
5. **下游仓库不在本次范围**。理由：属各自项目 scope；本仓库只保证 `e2e-shared` 的同步契约不被破坏并在文档中给出迁移告示。

## 6. 未决事项（进入计划作为 Decision 项）

- 打包目标已裁定为“进 dist → 复制进 nop-entropy”；打包链由 `nop-chaos-next` 自己补齐，**不要求改 `nop-chaos-flux`**；上游只做最小组织；**test-support 单独 JAR 放到 `nop-entropy/nop-frontend-support` 下（已裁定）**。仍需定案具体 JAR artifactId、模块名、运行时参数名，；**flux debugger 单独剥离为 `nop-frontend-support/nop-flux-debugger`（已定案）**。
- `page.route` 的替代策略：复用宿主 `apps/main/src/flux/mockData.ts` + MSW、flux-test gateway `intercept.register/resolve`、或用 `ft.addInitScript` 预置。必须在试点阶段定案并写进 owner doc。
- `e2e-shared` 最终形态：删除、冻结为下游历史副本、或改成 `ft` 版并重新同步下游。用户裁定本仓库退出 Playwright，但下游兼容策略仍需单独登记。
- 上游 `flux-guide/13-testing.md`、`docs/references/e2e-test-diagnostic-guide.md` 等仍写 Playwright，属于上游文档漂移；本仓库不代修，只在本仓库文档里标注真实契约。

## 7. 证据索引

- 上游 CLI：`../nop-chaos-flux/packages/flux-test-server/src/cli.ts`、`../nop-chaos-flux/packages/flux-test-server/src/spec-discovery.ts`
- 上游迁移手册：`../nop-chaos-flux/docs/references/e2e-migration-handbook.md`
- 上游 driver：`../nop-chaos-flux/packages/flux-test-driver/src/ft.ts`、`../nop-chaos-flux/packages/flux-test-driver/src/kernel.ts`、`../nop-chaos-flux/packages/flux-test-driver/src/expect.ts`
- 上游内核：`../nop-chaos-flux/packages/nop-debugger/src/automation.ts`、`../nop-chaos-flux/packages/nop-debugger/src/controller.ts`
- 宿主调试：`apps/main/src/flux/fluxDebug.ts`、`apps/main/src/flux/adapter.ts`、`packages/e2e-shared/src/debugFlux.ts`
- 本仓库 e2e：`playwright.config.ts`、`playwright.flux-prototype.config.ts`、`tests/e2e/`
- 版本与同步：`apps/main/package.json`、`libs/README.md`、`docs/references/flux-sync-spec.md`、`scripts/repack-flux-and-refresh.sh`、`scripts/refresh-libs-deps.sh`、`tools/pack-sdks.mjs`
