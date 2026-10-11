# 2026-10-11-0001 移除 AMIS 支持，收敛为 Flux-Only 渲染栈

> Plan Status: completed
> Last Reviewed: 2026-10-11
> Source: 2026-10-11 live repo audit（本计划 Current Baseline 即审计记录）；用户决策：仅保留 flux 支持，现有内容另存历史分支（2026-10-11 用户批准执行，draft → active）
> Related: `docs/plans/30-amis-react19-jsx-transform-remediation-plan.md`（本计划完成后标注 superseded）

## Purpose

把 host 应用从 AMIS + Flux 双渲染引擎收敛为 **Flux-only**：删除全部 AMIS 运行时、工作区包、npm 依赖、构建脚本、E2E 双引擎设施与面向 AI 的指南；删除前的完整可运行状态（含当前未提交工作）保存到历史分支 `archive/amis-support`。收口后 master 上满足：`grep -ri amis` 仅剩白名单内的历史性注释/文档，`pnpm install / typecheck / build / lint / test` 与 flux E2E 全绿。

## Current Baseline

以下均为 2026-10-11 在 live repo 逐项核实的事实：

**渲染双引擎并存**

- `RouteRenderer.tsx`（apps/main/src/router）同时分支 `pageType === 'amis'`（→ `AmisRouteEntry`）与 `'flux'`（→ `FluxRouteEntry`）；`MenuItem.pageType` 联合类型为 `'builtin' | 'plugin' | 'amis' | 'flux' | 'iframe' | 'external'`（packages/shared/src/types/menu.ts）。
- `apps/main/public/data/menu-config.json` 中有 2 条 amis 菜单：`/amis/preview`、`/amis-tabs-test`，对应数据文件 `apps/main/public/data/amis-preview.json`、`amis-tabs-test.json`。
- `apps/main/src/amis/`（adapter.ts、AmisRouteRenderer.tsx、init.ts、providers.ts、xuiComponents.ts、vueFormItemRegister.ts、vueRendererRegister.ts、components/IconPicker.tsx）+ `apps/main/src/router/AmisRouteEntry.tsx` 是 host 侧 amis 运行时；`App.tsx` 挂了一个无条件 `import('./amis/init')` 的 effect。
- `apps/main/src/styles/`：`amis-reset.css`、`amis-fix.css` 由 `styles/index.css` 顶部 **无条件 @import**（非懒加载），`amis-theme-bridge.css` 由 `apps/main/src/amis/init.ts` 懒加载；`styles/themeContract.test.ts` 有针对 AMIS bridge 的契约用例。

**amis-core 存在一个非 amis 消费面（唯一真正的代码耦合，必须先解耦再删包）**

- `apps/main/src/services/http.ts` 对 **所有请求**（含 flux 页面的 RPC/GraphQL）使用 `@nop-chaos/amis-core` 的 `transformGraphQLRequest`（请求方向，http.ts:95-112）和 `normalizeGraphQLResponse`（响应方向，http.ts:128-132）；`httpAjax.test.ts` vi.mock 该包。除 `apps/main/src/amis/` 外，这是 `@nop-chaos/amis-core` 在业务代码中的唯一 import 点（已 grep 核实）。
- flux 侧 `apps/main/src/flux/adapter.ts` 中的 `flux:amis-static-fields`、`flux:amis-tree-source` transformer 与 `styles/flux-spacing.css` 中的 "AMIS parity" 注释是 **nop-entropy GenPage 产物的 AMIS 语义兼容层，与 amis 引擎无关，保留不删**。

**工作区包与依赖**

- 整包待删：`packages/amis-core`（`@nop-chaos/amis-core`）、`packages/amis-react`（`@nop-chaos/amis-react`，含 vite-amis-render-child compat 插件与 vue renderer/form-item 桥）。
- `apps/main/package.json`：devDeps `@nop-chaos/amis-core`、`@nop-chaos/amis-react`；deps `amis`/`amis-core`/`amis-ui`/`amis-formula`（file: libs tgz）+ `office-viewer`（全仓 tracked src 零 import，唯一消费者是被删的 amis-react，可随之删除）。
- `libs/`：`amis-6.13.1-fix.0.tgz`、`amis-core-…`、`amis-formula-…`、`amis-ui-…`、`office-viewer-0.3.14.tgz`（均 git-tracked）。
- 构建链：`apps/main/package.json` 的 `build`/`build:analyze` 第一步执行 `scripts/ensure-amis-file-deps-built.mjs`；`tsconfig.base.json` 有 4 条 `@nop-chaos/amis-*` paths；`eslint.config.js:197-199` 有指向将删文件的 override；根 `package.json` 有 6 个 amis 相关 scripts（`dev:main:amis-prototype`、`import:amis`、`import:upstreams`、`test:e2e:amis-prototype`、`sync:amis(:build)`、`rebuild:amis-flux:build`）；存在 `playwright.amis-prototype.config.ts`、`apps/main/.env.amis-prototype`、`scripts/{ensure-amis-file-deps-built.mjs,import-amis-to-libs.sh,sync-amis.sh,rebuild-amis-flux-and-build.sh}`。`apps/main/vite.config.ts` 无 amis 引用（mode 靠 `.env.amis-prototype` 约定加载，已核实）。

**页面模型 / 扩展契约**

- `packages/shared/src/utils/menuConfig.ts` 校验器接受 `'amis'` 并强制其 schemaPath；`packages/shared/src/types/pageTransformer.ts` pageType 为 `'amis' | 'flux'`；`packages/extension-host` pageTransformers 测试用 `pageType: 'amis'`；`apps/main/src/services/menuMapper.ts` 把后端 `component === 'AMIS'` 映射为 amis 页（`toPageType` + schemaPath 分支）；`apps/main/src/services/pageApi.ts` 有 amis/flux 共用的 `fetchAmisPage`/`fetchPageSchema`（flux 继续用 `fetchPageSchema` + `schemaAsset.ts`，仅删 amis 半边）；`apps/main/src/hooks/useRuntimeCapabilities.ts` 有 `needsAmis`（全仓零消费者，已核实）。
- 扩展共享模块契约把 `amis/amis-core/amis-ui/amis-formula` 暴露给 extension：`apps/main/src/plugins/sharedModules.ts`（直接 import 四个 amis npm 包并注册）、`packages/shared/src/plugins/sharedModuleNames.ts`、`packages/extension-dev/src/contract.mjs`、`tools/extension-host-shell-plugin.mjs`、`tools/pack-sdks.mjs`（SDK 打包清单含 4 个 amis tgz）。

**E2E 双引擎设施（含跨项目契约）**

- `packages/e2e-shared`：`AmisAdapter.ts`、`engine.ts`（默认引擎为 `'amis'`）、`types.ts`（`EngineType = 'amis' | 'flux'`、`ENGINE_TYPES`）、`engine.test.ts`、`MockAuthAdapter.ts`/`fixtures.ts`（amis 相关夹具），公开导出 `createEngine/getEngineType` 等被下游消费。
- `tests/e2e/`：amis 专属 spec 至少有 `amis-css-isolation / amis-demo / amis-preview-crud / amis-prototype / amis-react19-transition / amis-tabs-rendering / tmp-amis-jsx-warning`；`lazy-loading`、`c1a-visual-acceptance`、`extension-dev-tooling`、`ai-workbench-styles`、`crud-style-parity`、`crud-pagination-gap`、`crud-visual-diagnostic` 中含 amis/引擎引用，需逐 spec 裁决（删或迁 flux）；`tests/e2e/support/auth.ts` 的 mock sitemap 含 `/amis/preview` 条目。`crud-dialog-actions / crud-index-column / crud-pagination-i18n / crud-selection-no-refetch`、`flux-crud-*` 已核实不含 amis 引用，保留。
- 下游：`nop-app-erp` `tests/e2e/pages/{AmisAdapter,engine,index}.ts`、`crud-smoke.example.spec.ts` 消费 e2e-shared 的双引擎概念；`missions/e2e-upgrade.json` 是活跃 mission，其 roadmap（docs/backlog/e2e-upgrade-roadmap.md）多项以 "AMIS/Flux 双引擎" 为前提。

**文档与指南**

- 仓库根 `amis-guide/`（面向 AI 的 AMIS 指南，AGENTS.md 引用为权威来源）；`AGENTS.md` 多处指示查阅 amis-guide；`docs/design/`：`amis-theme-bridge.md`、`amis-flux-json-prototyping-demo.md`、`amis-flux-rendering-engine-integration.md`、`flux-vs-amis-ajax-parameter-mapping.md` 4 篇 owner doc + index/overview/backend-integration/main-bundle-dependency-spec（含 `host-amis-*`/`vendor-amis-*` chunk 族）/package-exports-spec/styling-system-specification/e2e-shared-infrastructure/e2e-frontend-mode/page-json-extension-point/extension-development-guide 等提及 amis；`docs/testing/`：`03-amis-dom-selector-reference.md` + index/01/02/04 提及；`docs/index.md`、`docs/source-of-truth-and-precedence.md`、`README.md`、`README.en.md` 提及；`docs/analysis/` 多篇带 amis 的**带日期历史分析**（保留为历史，不改写）；`docs/plans/30-amis-react19-jsx-transform-remediation-plan.md`（completed，将被 supersede）。
- 工作树当前不干净：13 个已修改 + 9 个未跟踪文件（flux 同步/走查相关 WIP），归档分支必须覆盖这一状态。
- git 拓扑：bare 仓库 + worktree（`nop-chaos-next-master` 在 master，另有 `test-dev-features` worktree）；无既有 `archive/*` 分支命名惯例（自定 `archive/amis-support`）。

## Goals

- master 上 AMIS 渲染引擎整体移除：host 只保留 `builtin | plugin | flux | iframe | external` 五种 pageType，flux 渲染路径行为不变。
- `packages/amis-core`、`packages/amis-react`、4+1 个 libs tgz、全部 amis 构建/同步脚本、playwright amis 配置、根 scripts 从仓库消失；lockfile 重新生成。
- 共享 HTTP 层的 GraphQL 请求/响应变换（现居 amis-core）迁入主应用自有模块并携带移植的 focused tests，flux 链路行为不变。
- 删除前完整状态（含未提交 WIP）保存为历史分支 `archive/amis-support`，可随时检出复原。
- 所有 owner docs（AGENTS.md、docs/design、docs/testing、docs/index、README、amis 相关 plan、e2e-upgrade mission/roadmap）同步到 flux-only 基线；跨项目契约变化被显式记录。

## Non-Goals

- 不修改兄弟项目：`nop-entropy`、`nop-app-erp`、`nop-chaos-flux` 仓库内的任何文件（下游 PageObject 适配只做记录与协调，见 Deferred）。
- 不删除 flux 内的 AMIS **语义**兼容层（`flux:amis-static-fields`、`flux:amis-tree-source`、"AMIS parity" 样式注释）——它们服务于后端 GenPage 产物，不是 amis 引擎。
- 不改写 `docs/analysis/` 下带日期的历史分析文档（历史快照性质）。
- 不做后端（nop-entropy）`render-mode=amis` 能力的变更；后端侧是否下线 amis 渲染属于后端项目自身范围。
- 不在本计划内重构 flux 渲染链路或调整 menu 模型（除移除 `'amis'` 字面量外）。

## Scope

### In Scope

- Phase 0 归档分支 + 基线验证；Phase 1 HTTP 层解耦；Phase 2 host/shared/extension-host 的 amis 运行时与页面模型移除；Phase 3 工作区包/依赖/工具链删除；Phase 4 E2E 收敛 flux-only；Phase 5 文档与 mission 同步；Phase 6 closure audit。
- 收口判据：master 工作树（排除下述白名单）`grep -ri amis` 零命中。白名单：`apps/main/src/flux/adapter.ts` 及其测试（AMIS 语义兼容 transformer）、`apps/main/src/styles/flux-spacing.css`（对齐注释）、`flux-lib/**`（兄弟项目源码镜像，AMIS parity 注释）、`packages/theme-tokens/src/styles.css`（token 语义别名注释）、`apps/main/src/services/menuMapper.test.ts` 与 `packages/shared/src/utils/menuConfig.test.ts` 中的"已移除能力拒绝"回归守卫用例、`tests/e2e/extension-dev-tooling.spec.ts` 的负向断言（注册表含 flux、不含 amis）、`apps/main/src/services/nopRpcResolver.ts` 已改为指向本地 `./graphql/` 模块（无 amis 字样）、`packages/e2e-shared/src/types.ts` 与 `.github/workflows/e2e.yml` 的移除注记、`docs/testing/02-cross-project-e2e-debugging.md` 的契约变化告示与下游诊断行（下游前端/后端仍含 amis，诊断语境有效）、`docs/index.md` 的 docs/bugs 索引（历史档案）、`missions/e2e-upgrade.json` 描述注记、`docs/backlog/e2e-upgrade-roadmap.md`（历史 roadmap + 头部注记）、`docs/analysis/**` 与 `docs/bugs/**`（历史档案）、`docs/logs/**`（带日期执行历史，closure audit FINDING-2 补录）、`docs/plans/`（本计划及 30 号 supersession 注记）、`tools/verdaccio/**`（第三方 npm 缓存）。

### Out Of Scope

- 下游仓库（nop-app-erp / nop-entropy-e2e）中 AMIS PageObject、`E2E_ENGINE=amis` 矩阵、`render-mode=amis` 用例的迁移（successor ownership，见 Deferred But Adjudicated）。
- 后端 amis 渲染能力下线。
- `docs/analysis/` 历史文档改写、flux 渲染链路优化。

## Execution Plan

### Phase 0 - 归档分支与基线验证

Status: completed
Targets: git branches / 未提交 WIP

- Item Types: `Decision | Proof`

- [x] 在 master 上把当前工作树全部内容（含未跟踪文件）提交为一个 checkpoint commit（如 `chore: checkpoint before amis removal (flux sync WIP + walkthrough)`），使 master 主线连续且工作树干净
- [x] 在该 checkpoint 上创建分支 `archive/amis-support`（`git branch archive/amis-support`），确认 `git log -1 archive/amis-support` 即 checkpoint，且 `libs/amis-*.tgz`、`amis-guide/`、`packages/amis-*` 均在分支内
- [x] 基线记录：跑 `pnpm typecheck && pnpm test` 记录当前通过基线写入 `docs/logs/2026/10-*.md`（后续 Phase 以此为回归参照）

Exit Criteria:

- [x] `git status` 干净；`archive/amis-support` 存在且指向含全部 amis 资产与 WIP 的 commit
- [x] 基线验证结果已记录到 daily log
- [x] No owner-doc update required（纯 git 操作）

### Phase 1 - HTTP 层与 amis-core 解耦

Status: completed
Targets: `apps/main/src/services/http.ts`、`apps/main/src/services/`（新模块）、`packages/amis-core/src/core/graphql*`（只读移植源）

- Item Types: `Fix | Proof`

- [x] 新建 `apps/main/src/services/graphql/`（执行时调整为目录而非单文件，保持与归档分支的可 diff 性）：`graphql.ts`、`graphqlArgs.ts`、`graphqlFilter.ts`、`url.ts`、`types.ts`（类型更名 `AmisRequestOptions` → `GraphQLRequestOptions`，去除 `_page`/`AmisPageObject` 运行时耦合），移植 `transformGraphQLRequest`、`normalizeGraphQLResponse`
- [x] 将 `packages/amis-core/src/core/graphql.test.ts`、`graphqlArgs.test.ts`、`graphqlFilter.test.ts` 移植为同名 colocated tests（31+11+67=109 用例，断言语义保持）
- [x] `http.ts` 改为 import 本地模块（保留动态 import 分包行为，`getAmisRequestTransforms` → `getGraphQLTransforms`），删除对 `@nop-chaos/amis-core` 的类型与运行时引用；`httpAjax.test.ts` 的 vi.mock 目标同步替换为 `./graphql/graphql`
- [x] 复核 `packages/amis-core` 其余导出在 `apps/main/src`、`packages/{shared,core,ui,extension-host,extension-dev,e2e-shared}` 内确无其他消费者（grep 证明，2026-10-11 执行记录：仅 `apps/main/src/amis/` 使用，Phase 2 删除）

Exit Criteria:

- [x] `grep -rn "@nop-chaos/amis-core" apps/main/src packages/*/src --include="*.ts*"` 在排除 `apps/main/src/amis/` 后零命中
- [x] 移植后的 graphql focused tests 绿；`pnpm --filter @nop-chaos/main test` 全绿（59 files / 522 tests，含移植的 109 用例）
- [x] No owner-doc update required（行为不变的重构；如执行中发现语义偏差，回写 `docs/design/backend-integration.md` 并在此勾选项注明）

### Phase 2 - host 应用与 shared/extension-host 页面模型移除 amis

Status: completed
Targets: `apps/main/src`、`packages/shared`、`packages/extension-host`、`apps/main/public/data`

- Item Types: `Fix | Proof`

- [x] 删除 `apps/main/src/amis/` 整目录、`apps/main/src/router/AmisRouteEntry.tsx`；`RouteRenderer.tsx` 删除 `pageType === 'amis'` 分支；`App.tsx` 删除 `ensureAmisRuntime` effect
- [x] 删除 `apps/main/src/hooks/useRuntimeCapabilities.ts`（零消费者）；styles：删 `amis-reset.css`、`amis-fix.css`、`amis-theme-bridge.css`，`index.css` 去掉两条 @import，`themeContract.test.ts` 删 AMIS bridge 用例（保留其余主题契约）
- [x] `menu-config.json` 删除 `/amis/preview`、`/amis-tabs-test` 两条菜单；删除 `apps/main/public/data/amis-preview.json`、`amis-tabs-test.json`
- [x] `packages/shared/src/types/menu.ts` pageType 联合类型移除 `'amis'`；`menuConfig.ts` 校验器移除 `'amis'` 分支与其 schemaPath 强制；`packages/shared/src/types/pageTransformer.ts` 收敛为 `'flux'`；`packages/extension-host` pageTransformers 测试改用 `pageType: 'flux'`
- [x] `apps/main/src/services/menuMapper.ts` 删除 `component === 'AMIS'` → amis 映射与 schemaPath amis 分支（后端 AMIS 菜单此后落入 builtin 兜底 → ServerErrorPage，属预期；menuMapper.test.ts 增"unsupported AMIS → builtin fallback"守卫用例）；`pageApi.ts` 删除 `fetchAmisPage`，页面缓存并入 `fetchPageSchema`（`clearAmisPageCache` → `clearPageCache`，缓存行为与用例保留）；`schemaAsset.ts` 错误文案去掉 "amis" 字样
- [x] 扩展共享模块：`apps/main/src/plugins/sharedModules.ts` 删除四个 amis npm 包 import 与注册；`packages/shared/src/plugins/sharedModuleNames.ts` 删除 `amis/amis-core/amis-ui/amis-formula`；`packages/extension-dev/src/contract.mjs` 允许清单同步删除
- [x] `apps/main/src/plugins/sharedModules.test.ts`、`packages/shared`（menuConfig.test.ts 改为"拒绝已移除 pageType"守卫）、menuMapper.test.ts、pageApi.test.ts 同步更新并全绿
- [x] 执行中发现并一并处理：`examples/amis-prototype-demo`（amis-prototype 模式演示扩展，pageType 'amis' 导致 typecheck 失败）整目录删除；`apps/main/.env.amis-prototype` 删除（Phase 3 计划项提前落地）；`nopRpcResolver.ts` 中指向 AMIS 实现的注释改为指向本地 `./graphql/` 模块

Exit Criteria:

- [x] `grep -rni amis apps/main/src packages/shared/src packages/extension-host/src packages/extension-dev/src` 仅剩白名单（flux 语义兼容注释 + 两个已移除能力守卫测试）
- [x] `pnpm typecheck` 绿（27/27 任务）
- [x] `pnpm test` 全绿（26/26 任务；main 59 files / 522 tests）
- [x] `docs/design/page-json-extension-point.md`、`docs/design/extension-development-guide.md` 中 pageType/共享模块清单已更新（本 Phase 改变 live contract；文档正文更新可与 Phase 5 合并执行，但本 Phase 结束时两文档不得与代码矛盾——若延后须在本 Phase 日志中显式记录）→ 延后至 Phase 5 统一更新，本条记录于 daily log

### Phase 3 - 工作区包、依赖与工具链删除

Status: completed
Targets: `packages/amis-core`、`packages/amis-react`、`libs/*.tgz`、根与应用级构建配置、`scripts/`、`pnpm-lock.yaml`

- Item Types: `Fix | Proof`

- [x] 删除 `packages/amis-core/`、`packages/amis-react/` 整目录
- [x] `apps/main/package.json`：删除 deps `amis/amis-core/amis-ui/amis-formula/office-viewer`（office-viewer 删除前再次 grep 全仓确认零 import——tracked src 无任何引用）与 devDeps `@nop-chaos/amis-core`、`@nop-chaos/amis-react`；`build`/`build:analyze` 移除 `ensure-amis-file-deps-built.mjs` 步骤
- [x] 删除 `libs/amis-6.13.1-fix.0.tgz`、`libs/amis-core-6.13.1-fix.0.tgz`、`libs/amis-ui-6.13.1-fix.0.tgz`、`libs/amis-formula-6.13.1-fix.0.tgz`、`libs/office-viewer-0.3.14.tgz`（`libs/README.md` 已同步为仅 `nop-chaos-flux-0.1.0.tgz`）
- [x] 删除 `scripts/ensure-amis-file-deps-built.mjs`、`scripts/import-amis-to-libs.sh`、`scripts/sync-amis.sh`、`scripts/rebuild-amis-flux-and-build.sh`；根 `package.json` 删除 `dev:main:amis-prototype`、`import:amis`、`test:e2e:amis-prototype`、`sync:amis`、`sync:amis:build`、`rebuild:amis-flux:build`，`import:upstreams` 改为仅 `import:flux`
- [x] 删除 `playwright.amis-prototype.config.ts`、`apps/main/.env.amis-prototype`（Phase 2 已删）；`tsconfig.base.json` 删除 4 条 `@nop-chaos/amis-*` paths；`eslint.config.js` 删除指向已删文件的 override
- [x] `pnpm install` 重新生成 lockfile；`pnpm-lock.yaml` amis 计数 0（`examples/extension-demo-external` 一并清理：package.json 四个 amis deps、sdks/ 四个 amis tgz、preinstall check-sdks 清单、verify-imports 清单、两份 extension-host-shell-plugin.mjs 副本同步 tools/ 版）
- [x] `tools/pack-sdks.mjs` 移除 4 个 amis tgz 与对应映射；`tools/extension-host-shell-plugin.mjs` 移除 amis externals
- [x] 执行中发现并一并清理：`scripts/main-bundle-utils.mjs` 全部 amis/office-viewer chunk 分类与 `MAIN_EXTERNAL_BUILD_REQUIREMENTS` 机制（含 `getMainExternalBuildRequirements`/`getMissingMainExternalBuildOutputs`/`getMainExternalPackageAliases` 三个死导出，后者连带 `apps/main/vite.config.ts` 的空 alias 调用）；`scripts/analyze-main-chunk-graph.mjs` 的 bridge 类型与 amis cycle family；`scripts/build-nop-shared.mjs` 的 amis facade/RENDERER_ENGINE 条目；`scripts/setup-env.mjs` 改为 flux-only；`scripts/refresh-libs-deps.sh` 与 `scripts/repack-upstreams-and-refresh.sh` 改为 flux-only；`scripts/repack-flux-and-refresh.sh`/`rebuild-flux-and-build.sh` 注释去 amis；根 `bundle-analysis.json`（2026-06-03 过期产物，现行工具链不再生成，visualizer 输出 dist/stats.html）删除
- [x] 附带修复存量 lint error（checkpoint 上已存在，非本计划引入）：`FluxRouteRenderer.tsx` 组件内 `eslint-disable react-hooks/exhaustive-deps` 触发 react-compiler 拒绝优化——hash query 解析提为模块级纯函数 `parseHashQuery()`，行为不变

Exit Criteria:

- [x] `pnpm install && pnpm typecheck && pnpm build && pnpm lint` 全绿（typecheck 23/23、build 13/13、lint 22/22 无 error）；`pnpm test` 22/22 任务全绿
- [x] `ls packages/ libs/` 无 amis 资产；`grep -rn "amis" package.json apps/main/package.json tsconfig.base.json eslint.config.js pnpm-lock.yaml` 零命中
- [x] knip：`audit:knip` 独立脚本（不在 lint/test 链），且在 checkpoint 上即为失败状态（存量 unused exports 19 项）——本次未新增因删除产生的孤儿导出（本次定位的 `getMissingMainExternalBuildOutputs` 等已随机制删除）
- [x] `bundle-analysis.json` 处置完成：过期产物删除；新基线由 build:analyze 实测 dist/assets 8.2MB（旧分析 2026-06-03 记录 totalSize 17.5MB，其中 amis 9.2MB），结果记录于 daily log
- [x] `docs/design/main-bundle-dependency-spec.md` 的 amis chunk 族/依赖分层段落已更新 → 延后至 Phase 5 统一执行（记录于本条）

### Phase 4 - E2E 收敛为 Flux-Only

Status: completed
Targets: `packages/e2e-shared`、`tests/e2e/`、`playwright*.config.ts`、`.github/workflows/e2e.yml`、`docs/testing/`

- Item Types: `Fix | Proof`

- [x] `packages/e2e-shared`：删除 `AmisAdapter.ts`；`types.ts` `EngineType` 收敛为 `'flux'`（保留类型别名供下游兼容，附迁移注记）、`ENGINE_TYPES=['flux']`；`engine.ts` 重写为 flux-only（`getEngineType()` 恒 `'flux'`、`createEngine()` 恒 `FluxAdapter`）；`engine.test.ts` 重写为 flux-only 断言；`MockAuthAdapter.ts` mock sitemap 移除 amis 条目（legacy + MenuItem 两种形态）；`index.ts` 移除 AmisAdapter 导出
- [x] 删除 amis 专属 spec：`amis-css-isolation / amis-demo / amis-preview-crud / amis-prototype / amis-react19-transition / amis-tabs-rendering / tmp-amis-jsx-warning`；逐 spec 裁决（清单）：`c1a-visual-acceptance`（AMIS 视觉基线对比，前提消失）→ 删；`crud-style-parity`（flux vs amis 原型对比）→ 删；`lazy-loading` → 移除 AMIS describe 块与 mock amis 菜单项，保留 Flux/Bundle 两个 describe；`crud-pagination-gap`、`crud-visual-diagnostic` → 迁为 flux-prototype 单模式（剥 amis 分支）；`ai-workbench-styles` → 删除"AMIS 全局 css 污染"用例（污染源已不存在）；`extension-dev-tooling` → 改为负向断言（注册表含 flux、不含 amis/amis-core）——加入白名单
- [x] `tests/e2e/support/auth.ts` mock sitemap 移除 `/amis/preview` 条目（legacy + MenuItem 两种形态）
- [x] 跨项目契约落档：`docs/testing/02-cross-project-e2e-debugging.md` 头部增"2026-10-11 契约变化"告示（E2E_ENGINE=amis 失效、AmisAdapter 删除、render-mode=amis 页面落 ServerErrorPage、下游需迁移）；§2.5 重写为 flux-only 现状；env 表更新；删除 `03-amis-dom-selector-reference.md`；`01-e2e-developer-guide.md` 整体 de-amis（架构图/组件表/引擎章节/环境变量/CI 章节含双引擎矩阵收敛说明）；`04` 移除 03 配套引用；`index.md` 移除 AMIS Prototype 行
- [x] `.github/workflows/e2e.yml`：双引擎矩阵（e2e-amis + e2e-flux job 与 engine 手动输入）收敛为单 e2e job
- [x] 附带修复存量 e2e 失败（checkpoint 上已失败，非本计划引入；证据：stash 后在 checkpoint 状态复跑同样失败）：`permission.spec.ts` —— checkpoint WIP 为 usePermissionGuard 增平台 admin 直通后，mock 模式登录响应（应用内 MSW，`apps/main/src/services/mockApi/auth.ts`）默认角色含 `admin`，默认用户绕过全部角色过滤。修复：mock 用户角色改为按用户名推导（`admin`/`nop-admin` 才带平台 admin），默认 `nop` 为非 admin；spec 注释更新。WIP 的直通语义（及其单测）不受影响
- [x] `pnpm test:e2e` 全绿：98 passed / 0 failed / 19 skipped（flux 套件）；`pnpm --filter @nop-chaos/main test` 58 files / 516 tests 全绿；`pnpm --filter @nop-chaos/e2e-shared test` 40 tests 全绿

Exit Criteria:

- [x] `grep -rni amis packages/e2e-shared/src tests/e2e/` 仅剩白名单（extension-dev-tooling 的负向断言字面量）
- [x] `pnpm test:e2e` 全绿，结果记入 daily log（AGENTS.md 要求 unit+e2e 双绿记录）
- [x] `docs/testing/02-cross-project-e2e-debugging.md` 含跨项目契约变化章节（已落地）

### Phase 5 - 文档、指南与 Mission 同步

Status: completed
Targets: `AGENTS.md`、`amis-guide/`、`docs/`、`README*.md`、`missions/`、`docs/backlog/`、`docs/plans/30-*`

- Item Types: `Decision | Fix | Proof`

- [x] 删除仓库根 `amis-guide/` 整目录；`AGENTS.md` 移除 amis-guide/AMIS 相关章节（Scope、Workspace Layout、查阅指引），flux 指引保持指向 `../nop-chaos-flux/flux-guide/`；顺带更正过期的 pageType 双值表述为现行五值
- [x] `docs/design/`：删除 `amis-theme-bridge.md`、`amis-flux-json-prototyping-demo.md`、`amis-flux-rendering-engine-integration.md`、`flux-vs-amis-ajax-parameter-mapping.md`；按 Minimum Rules 14（只写最终状态）完成 overview / backend-integration / main-bundle-dependency-spec（amis chunk 族与外部 tarball 依赖、ensure-amis 门禁删除，对照现行 chunk 规则核实）/ package-exports-spec / styling-system-specification / e2e-shared-infrastructure / e2e-frontend-mode / page-json-extension-point / extension-development-guide / shell-profiles / flux-rpc-parameter-transformation 的 de-amis 重写（由独立子 agent 执行，逐文件处置清单见当日 daily log）
- [x] `docs/index.md`（AMIS 路由行、Sibling References、design 表两行）、`docs/source-of-truth-and-precedence.md`（AMIS 知识源改为 flux-guide）、`README.md`/`README.en.md`（flux-only 表述、结构树、上游刷新流程）
- [x] `docs/plans/30-amis-react19-jsx-transform-remediation-plan.md` 加 `Supersession Note`，Plan Status → `superseded`
- [x] `missions/e2e-upgrade.json` description 改写为 flux-only 现状（JSON 校验通过）；`docs/backlog/e2e-upgrade-roadmap.md` 头部加历史注记，正文历史条目原样保留
- [x] `docs/skills/`（governance 步骤、deep-audit 规则、discovery prompt）与 `docs/references/`（build-guide 重排、style-interaction、mock-data）de-amis
- [x] 执行中发现并一并清理：`prototypes/amis-demo/`（已删模式的原型数据目录，零引用）、`examples/extension-demo/extension-host-shell-plugin.mjs`（第三份 plugin 副本，同步 tools/ 版）、`docs/testing/02` 的 5 处死链/过时行（§3.5 anchor、错误 8 的 .cxd-* 建议、mock/live 对照表引擎行、反模式 8 双侧切换叙事、§10 死链设计文档引用）
- [x] 全仓终扫完成（117 → 白名单外零代码引用；剩余命中逐项归类记录于 daily log）

Exit Criteria:

- [x] 白名单外 `grep -ri amis` 零代码引用；`docs/index.md`、`AGENTS.md` 不再引导读者前往已删除资源
- [x] `docs/design/index.md` 目录表与实际文件一致（子 agent 已核查无死链）
- [x] daily log 已更新（本 Phase 即 owner-doc 更新载体，逐文件清单在案）

### Phase 6 - Closure Audit

Status: completed
Targets: 全仓

- Item Types: `Proof`

- [x] 独立子 agent 执行 closure audit：逐 Phase 核对 Exit Criteria、抽查 graphql 调用链/RouteRenderer flux 分支/e2e-shared engine/共享模块三处清单一致性等关键 live code path、核对白名单外 grep、核对 deferred 分类诚实性（auditor 独立 fresh session，详见 Closure 节证据）
- [x] `pnpm typecheck && pnpm build && pnpm lint && pnpm test && pnpm test:e2e` 最终一轮全绿并记录（23/23、13/13、22/22、22/22、e2e 98 passed/0 failed/19 skipped）
- [x] audit 证据（findings 摘要 + 命令输出）写入本文件 Closure 节与 daily log；audit 的 2 个 minor findings 已当轮修复并复核

Exit Criteria:

- [x] closure audit 记录在案（verdict: partial，仅 2 个 minor findings，均已修复并复核，无 only-partial landing）
- [x] 全部验证命令最终轮全绿并记录

## Closure Gates

- [x] 所有 in-scope live defect 已修复：无（本计划为能力移除，Phase 1 解耦为唯一行为敏感点，已有移植测试覆盖）
- [x] 所有 in-scope contract drifts 已收敛：pageType 模型、扩展共享模块契约、e2e-shared 公开导出均已收敛为 flux-only
- [x] 行为/契约结果已达成：host 渲染仅 flux/builtin/plugin/iframe/external；`archive/amis-support` 可完整复原删除前状态
- [x] 必要 focused verification 已完成：graphql 移植测试 109 用例、sharedModules/menuConfig/pageTransformers 更新后的单测、flux E2E 套件 98/0
- [x] 不存在被静默降级到 deferred / follow-up 的 in-scope live defect 或 contract drift
- [x] 受影响 owner docs 已同步到 live baseline（AGENTS.md、docs/design、docs/testing、README、plans/30、missions/roadmap）
- [x] 独立子 agent closure-audit 已完成并记录证据
- [x] `pnpm typecheck`（23/23）
- [x] `pnpm build`（13/13，无循环/无分层违规）
- [x] `pnpm lint`（22/22，0 error）
- [x] `pnpm test`（22/22 任务；main 58 files / 516 tests；e2e-shared 5 files / 40 tests）
- [x] `pnpm test:e2e`（98 passed / 0 failed / 19 skipped，全量）

## Deferred But Adjudicated

### 下游仓库 AMIS E2E 资产迁移（nop-app-erp / nop-entropy-e2e）

- Classification: `moved to explicit successor ownership`
- Why Not Blocking Closure: 属兄弟项目自身 scope（同 extension 边界规则）；本仓库全部门禁不依赖下游仓库状态，且契约变化已在 `docs/testing/02-cross-project-e2e-debugging.md` 显式落档供下游知悉。
- Successor Required: `yes`
- Successor Path: 由 nop-app-erp / nop-entropy-e2e 各自的 plan 承接（将其 `E2E_ENGINE=amis` 用例与 `AmisAdapter` 切换为 flux 引擎；e2e-shared 的消费以 Phase 4 后的导出面为准）。

### flux 内 "AMIS parity/兼容" 历史注释措辞

- Classification: `watch-only residual`
- Why Not Blocking Closure: 纯注释，不构成依赖或行为；保留有利于追溯 nop-entropy GenPage 语义来源。
- Successor Required: `no`
- Successor Path: 无

## Non-Blocking Follow-ups

- 后续若后端正式下线 `render-mode=amis`，可在 menuMapper 兜底路径上增加更明确的提示页（当前落 ServerErrorPage 已足够）。
- `docs/analysis/` 中 AMIS 对比类历史文档如需检索，可未来加索引注记说明其历史性质（不改写正文）。

## Risks And Rollback

- **HTTP GraphQL 变换迁移回归**（Phase 1）：以移植测试 + flux E2E 兜底；出问题可从 `archive/amis-support` diff 对照原实现修复，无需回滚整个移除。
- **扩展生态破坏**：仍在使用 `amis` 共享模块的 extension 升级后将无法加载——这是本计划的预期结果，但在 `extension-development-guide.md` 中必须写明。
- **整体回滚**：所有删除类工作发生在 checkpoint 之后；如需整体回滚，`git reset --hard archive/amis-support` 或从该分支重建即可。

## Closure

Status Note: 2026-10-11 完成。六个 Phase 全部 landed：amis 引擎（包/依赖/运行时/页面模型/E2E 双引擎/文档/指南）整体移除，master 收敛为 flux-only 基线，删除前完整状态保存于 `archive/amis-support`（checkpoint 0624db4）。独立 closure audit（fresh-session 子 agent，verdict: partial，仅 2 个 minor findings）当轮修复：FINDING-1 `.idea/nop-chaos-next-feat-upgrade-amis.iml` 解除跟踪（git rm --cached，文件留磁盘，gitignore 已覆盖；复核 `git ls-files` 剩余命中全为白名单历史档案）；FINDING-2 白名单补录 `docs/logs/**` 枚举。修复后无未决 findings，计划关闭。

Closure Audit Evidence:

- Auditor / Agent: 独立子 agent（fresh session，只读审计；与实现会话、Phase 5 文档子 agent 均不同会话）
- Evidence: audit 报告全文见当日会话记录，要点——五点一致性 PASS；核心行为抽查 PASS（http.ts:94-132 真实调用本地 graphql 模块且移植代码对 archive 原件 diff 仅类型改名；RouteRenderer flux 分支；engine 恒 FluxAdapter；共享模块三清单一致且 contract.test 钉 parity）；残留扫描代码面 10 文件全部白名单内；归档分支完整性 PASS（指向 0624db4，amis 资产可取回）；诚实性检查 PASS（两个计划外修复与存量失败记录与 daily log 一致）；验证复核全绿（typecheck 23/23、build 13/13、lint 22/22、test 22/22、e2e 全量 98/0/19）。审计后修复：`.idea/nop-chaos-next-feat-upgrade-amis.iml` 解除跟踪 + 白名单补录 `docs/logs/**`（本文件 Scope 节）。

Follow-up:

- 下游仓库迁移（见 Deferred But Adjudicated 的 Successor Path）
- 其余见 Non-Blocking Follow-ups
