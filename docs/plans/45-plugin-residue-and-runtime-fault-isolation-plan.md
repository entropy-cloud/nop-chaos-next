# 45 Plugin Residue And Runtime Fault Isolation Closure Plan

> Plan Status: completed
> Last Reviewed: 2026-10-16
> Source: docs/analysis/2026-10-15-deep-audit-governance/summary.md
> Related: docs/plans/33-remove-plugin-support-plan.md（C-1 的上游，已 completed 但 closure audit 漏检构建链残留）

## Purpose

把审计确认的 4 个 CRITICAL 缺陷和 3 个 HIGH 缺陷收口，恢复两个已崩溃的构建命令，消除「单个畸形扩展拖垮整个宿主」和「路由注册抛错即整站白屏」两条故障路径，并让 `bootstrapPromise` 的文档契约与实现一致。

## Current Baseline

**已成立的事实：**

- 分层契约全部通过机器验证：`packages/shared` 无 workspace 依赖、`flux-lib/ui` 不依赖 core/main、`packages/core` 不依赖 main、workspace 无循环、bundle 无分层违规、React 单例成立。
- `RouteRenderer.tsx:94` 已有局部 ErrorBoundary（05 计划的 P0-2 已修）。
- 扩展发现优先级链正确：`window.__NOP_EXTENSIONS__` → DOM scan → env/demo（`config.ts:215-229`）。
- page transformer 的错误隔离正确：抛错 transformer 被跳过并 `console.warn`，全部抛错则返回原始 schema，已有测试（`pageTransformers.test.ts:111-154`）。
- `@nop-chaos/theme-tokens` 已正确导出 `./styles.css` 入口（`package.json:16-21`），全仓仅 `main.tsx:18` 一处未使用它。
- 计划 33 已将 plugin 机制标记为 completed，主代码路径已移除。

**已确认的 gap（本计划 scope）：**

- G-1：`plugin-bridge` 19 处残留 → `pnpm generate:extension` 产出无法安装、`pnpm pack:sdk` 崩溃、`tsconfig.base.json:22-23` 指向已删包。
- G-2：`'plugin'` pageType 仍在 `types/menu.ts:9`、`menuConfig.ts:66,105`、`MockAuthAdapter.ts:104,297` 存活。
- G-3：`bootstrap.ts:257-260` 用 `.finally()` 无条件置 null，违背 `extension-system.md:222-228` 明文契约；叠加 page transformer 无幂等保护。
- G-4：`isShellExtension()` 仅校验 4 个字段，`bootstrap.ts:155,169,174,183` 无保护遍历，且位于 per-source try/catch 之外 → 整站 bootstrap 失败。
- G-5：`main.tsx` 顶层无 ErrorBoundary。
- G-6：`main.tsx:18` 跨包深导入，且被 `themeContract.test.ts:22,24` 写死断言。
- G-7：page transformer 无重复 id 检查，app 代码从不 `clearPageTransformers()`。

## Goals

- `pnpm generate:extension` 产出的项目可 `pnpm install` 成功。
- `pnpm pack:sdk` 可完整跑通。
- `tsconfig.base.json` 不再引用已删除包。
- 单个 extension 的畸形 config（`styles: {}` / 非数组 `i18nResources` 等）只跳过该 extension，宿主正常启动。
- 顶层渲染抛错有可见恢复 UI，而非整站白屏。
- `bootstrapPromise` 复用语义与文档一致，且有测试证明。
- `theme-tokens` 通过包入口消费，删除深导入与其对应的固化断言。

## Non-Goals

- 不在本计划内接线 CI 门禁、不修 jscpd/knip 配置盲区、不补文件级循环检测 → 归 `46-governance-gate-wiring-and-docs-drift-plan.md`。
- 不在本计划内清理 39 个未使用依赖 → 归 46 计划。
- 不在本计划内修复 README / AGENTS.md / overview.md 的文档漂移（但 Phase 1、3 会同步**被本计划改动所直接影响**的 owner doc）。
- 不做扩展沙箱隔离（iframe / CSP / ShadowRealm）→ 需要独立架构决策，见 Deferred But Adjudicated。
- 不引入文件级循环检测或重构 `http.ts` ↔ `authApi.ts` 循环 → 归 46 计划。
- 不改扩展配置合并语义（`loginUi.features` 不累积、`delta-merge` 未接入）→ 属优化候选，见 Deferred。

## Scope

### In Scope

- `plugin-bridge` 全部残留清除，含构建脚本、生成器、preinstall 门禁、发布产物、死 glob。
- `'plugin'` pageType 的最终移除，含类型、校验、mock 数据与相关测试。
- 扩展 config 校验补全 + per-extension 故障隔离边界修正。
- `bootstrapPromise` 复用语义修正 + 幂等保护 + 测试。
- 顶层 ErrorBoundary。
- `theme-tokens` 深导入改包入口 + 测试同步。

### Out Of Scope

- 文档全量漂移修正（README 死链、AGENTS.md pageType 数量、darkMode 机制表述）。
- 样式系统整改（`data-slot` 缺失、`cn()` 使用率、硬编码颜色）。
- 测试覆盖补齐（登录页、主题切换、dashboard）。
- 代码规范整改（导入分组、`useCallback` 密度、服务文件命名）。

## Execution Plan

### Phase 1 - Plugin 残留彻底清除

Status: completed
Targets: `scripts/generate-extension.mjs`、`tools/pack-sdks.mjs`、`tools/setup-extension.mjs`、`examples/extension-demo-external/scripts/{check-sdks,verify-imports}.mjs`、`tsconfig.base.json`、`scripts/build-nop-shared.mjs`、`scripts/main-bundle-utils.mjs`、`scripts/nop-shared-shims/`、`packages/shared/src/types/{menu,extension}.ts`、`packages/shared/src/utils/menuConfig.ts`、`packages/shared/src/http/url.test.ts`、`apps/main/src/config/systemMenus.ts`、`apps/main/public/`、`apps/main/public/data/menu-config.json`、`apps/main/public/locales/`、`packages/e2e-shared/src/MockAuthAdapter.ts`、`tests/e2e/support/{auth,demoRoutes}.ts`、`apps/main/src/router/AppRoutes.test.tsx`、`tailwind.config.ts`、`eslint.config.js`、`README.en.md`、`examples/extension-demo-external/package.json`、`docs/design/extension-system.md`

- Item Types: `Fix`, `Decision`, `Proof`

- [x] 删除 `scripts/generate-extension.mjs`（原 125/138 行）的两处 `'@nop-chaos/plugin-bridge': 'workspace:*'`；实跑 `pnpm generate:extension plan45-verify 4181` 并二次 `pnpm install`，确认生成项目 workspace 包正确 link，无 `ERR_PNPM_WORKSPACE_PKG_NOT_FOUND`
- [x] 删除 `tools/pack-sdks.mjs` 的 SDK 条目与头部注释中的包名；实跑 `pnpm pack:sdk` 通过，产出 6 个 tarball（无 plugin-bridge）
- [x] 删除 `tools/setup-extension.mjs`（原 185/389 行）的 peerDep 注入
- [x] 删除 `tsconfig.base.json`（原 22-23 行）的 `@nop-chaos/plugin-bridge` path alias
- [x] 清理 preinstall / 校验链：`examples/extension-demo-external/scripts/check-sdks.mjs` 的 tgz 硬依赖（7→6）、`examples/extension-demo-external/scripts/verify-imports.mjs` 的 `getPluginBridge` 断言；并删除 stale ghost tarball `sdks/nop-chaos-plugin-bridge-0.1.0.tgz`
- [x] 清理死构建配置：`scripts/build-nop-shared.mjs` 的 `FILE_NAMES`/`WORKSPACE_ENTRIES` 条目、`scripts/main-bundle-utils.mjs` 的两处 `pkg-plugin-bridge` chunk 规则、删除 `scripts/nop-shared-shims/plugin-bridge.js`、`tools/build-lib.mjs` 头部注释
- [x] 清理发布产物：删除 `apps/main/public/plugins/plugin-demo.system.js`、`apps/main/public/nop-shared/plugin-bridge.js`（并移除空的 `public/plugins/` 目录）、删除 stale 目录 `apps/plugin-demo/`（仅剩 node_modules，未纳入 git）
- [x] 移除 `'plugin'` pageType：更新 `packages/shared/src/types/menu.ts` 类型联合与 `pluginUrl` 字段、`packages/shared/src/utils/menuConfig.ts` 校验分支/错误文案/`pluginUrl` 断言、`packages/shared/src/types/extension.ts` 的 `ExtensionUserMenuItem.pluginUrl`；同步移除 `apps/main/src/config/systemMenus.ts` 的死 plugins 路由组（引用已删除的 `plugins-overview`/`plugins-management`）与 `pluginUrl` 映射
- [x] 清理全仓 mock/测试数据中的死 plugins 菜单组：`apps/main/public/data/menu-config.json`、`packages/e2e-shared/src/MockAuthAdapter.ts`（2 处投影）、`tests/e2e/support/auth.ts`（2 处投影）、`tests/e2e/support/demoRoutes.ts`
- [x] 更新 `menuConfig.test.ts`：将原 plugin 正/反用例替换为「`'plugin'` pageType 现在被拒绝」的回归测试
- [x] 修正 `AppRoutes.test.tsx` fixture：移除对已删 `routeOnlySystemMenuItems` plugins 条目的 sort 依赖，改为显式 `sort`，使「受限 home 回退到 `/dashboard`」断言确定化
- [x] 清理死 i18n：移除 `menu.plugins`/`menu.pluginsManagement`/`menu.pluginsDemo` 与整个 `plugins` 文案块（含引用 `@nop-chaos/plugin-bridge` 的 `bridgeDescription`），en-US / zh-CN 同步
- [x] 清理死 glob 与死文档：`tailwind.config.ts` 的 `examples/plugin-demo/src/**`、`eslint.config.js` 的同类 glob、`README.en.md` 的 `plugin-bridge/` 与 `plugin-demo/` 项目树行及 `examples/plugin-demo/` 引用
- [x] 裁定 `packages/shared/src/types/extension.ts:38` 的 `scope?: 'shell' | 'plugin'`：**保留**。该字段是仍在消费的 extension 契约（`bootstrap.ts:156` 据此跳过 plugin-scoped 样式的全局注入），其 "plugin" 指 extension 局部作用域样式，与已移除的 plugin 机制无关；plan 33 已作同裁定
- [x] 同步 lockfile：`pnpm install` 更新 `pnpm-lock.yaml`（仅移除 `examples/extension-demo-external` 的 plugin-bridge importer/package/snapshot 三段）
- [x] 实跑 `pnpm typecheck && pnpm build && pnpm lint && pnpm test` 全绿

Exit Criteria:

> 每个 Phase 完成后，必须逐条勾选本节。所有 `[x]` 后才能将 Phase Status 改为 `completed`。

- [x] `rg "plugin-bridge"`（排除 `docs/`、`node_modules/`、`dist/`、`.git/`、`pnpm-lock.yaml`）零命中
- [x] `rg "'plugin'" packages/shared/src apps/main/src packages/e2e-shared/src` 仅命中裁定保留项：`menuConfig.test.ts` 回归测试、`extension.ts` 的 `scope` 字段、`bootstrap.ts:156` 的 `scope` 消费
- [x] `pnpm generate:extension plan45-verify 4181` + `pnpm install` 成功（生成项目 `@nop-chaos/*` 正确 link）；验证产物已清理
- [x] `pnpm pack:sdk` 成功（6 tarball，退出码 0）
- [x] `pnpm typecheck`（23/23）、`pnpm build`（13/13，无 cycle/layer violation）、`pnpm lint`（0 error）、`pnpm test`（22/22，shared 177 + main 528 全过）退出码全 0
- [x] owner-doc 更新：`docs/design/extension-system.md` 的三处「插件清单声明」表述已移除、bootstrap 步骤 7 改为「合并用户菜单项（userMenuItems）」、并新增 `'plugin'` pageType / `pluginUrl` 移除的 baseline 说明
- [x] `docs/logs/2026/10-16.md` 已更新

### Phase 2 - 扩展故障隔离边界修正

Status: completed
Targets: `packages/extension-host/src/loadExtensions.ts`、`apps/main/src/extensions/bootstrap.ts`、`packages/extension-host/src/index.test.ts`、`apps/main/src/extensions/bootstrap.test.ts`

- Item Types: `Fix`, `Proof`

- [x] 补全 `isShellExtension()` 校验：新增 `order`（有限数）、`minHostApiVersion`（字符串）、`profiles`（字符串数组）、`languages`（语言数组）、`styles`（id/href + scope 枚举）、`builtinPages`（componentId + 可渲染 component）、`pageTransformers`（id + 函数 transform + 可选有限数 order）、`i18nResources`（lng + 对象 resource + 可选字符串 ns）、`i18n`（字符串 baseUrl + 字符串数组 languages）、`userMenuItems`（对象数组 + 字符串 id）
- [x] 校验语义：不通过的 extension 在 `loadExtensions` 阶段按 source 隔离——记 error 日志并跳过，不拖垮宿主；已在 owner doc 写明
- [x] 抽出 `applyExtensionDefinition(source, extension)`，在 `applyExtensionDefinitions` 内加 per-extension try/catch；单个 extension 应用失败记 error 日志，不影响其余
- [x] `applyExtensionI18nResources` 加 per-extension try/catch
- [x] `ensureStylesheet` 改为遍历 `link[data-extension-style]` 按 `dataset.extensionStyle` 匹配，不再把 id 插值进 CSS selector（含引号的 id 不再抛 `SyntaxError`）
- [x] i18n `baseUrl`：新增 `resolveSameOriginI18nBaseUrl`——同源校验（非同源记 warn 并跳过）+ 尾斜杠归一化；`response.data` 增加对象性校验
- [x] 补测试（`extension-host/src/index.test.ts`）：`it.each` 覆盖 10 类畸形 config（`styles`/`builtinPages`/`pageTransformers`/`i18nResources`/`userMenuItems`/`profiles`/`order`/`themes`/`languages`/`i18n`），断言坏 extension 被跳过、好 extension 仍加载
- [x] 补测试：`setup()` 抛错不丢弃后续 extension；无有效导出的模块被记录为契约错误
- [x] 补测试（`bootstrap.test.ts`）：单个 extension apply 阶段抛错时 `bootstrapExtensions()` 仍 resolve，后续 extension 仍应用
- [x] `pnpm --filter @nop-chaos/extension-host test`（63）与 `pnpm --filter @nop-chaos/main exec vitest run src/extensions`（18）全绿

Exit Criteria:

- [x] 新增测试用例覆盖畸形 config，且断言宿主仍正常启动（不止断言「不抛错」）：坏 extension 被跳过 + 好 extension 仍加载
- [x] 新增测试覆盖 `setup()` 抛错与无导出分支（超时分支已有既存测试 `times out stuck extension loads`）
- [x] `pnpm test` 全绿
- [x] owner-doc 更新：`docs/design/extension-system.md` 的 extension 校验字段清单与故障隔离语义已同步到实现（本 Phase 改变了 live contract）
- [x] `docs/logs/2026/10-16.md` 已更新

### Phase 3 - Bootstrap 幂等契约对齐

Status: completed
Targets: `apps/main/src/extensions/bootstrap.ts`、`packages/extension-host/src/pageTransformers.ts`、`packages/extension-host/src/runtime.ts`、`apps/main/src/extensions/bootstrap.test.ts`、`packages/extension-host/src/pageTransformers.test.ts`、`docs/design/extension-system.md`

- Item Types: `Fix`, `Decision`, `Proof`

- [x] `bootstrap.ts` 的 `.finally(() => { bootstrapPromise = null })` 改为仅在失败时 reset（`promise.catch(...)`），成功后二次调用复用已完成结果，与 `docs/design/extension-system.md` §3.4 契约一致
- [x] `registerPageTransformer` 增加重复 id 保护：同 id 再注册时替换旧注册（`console.warn` 提示），避免二次 bootstrap 累积/重复执行
- [x] `clearPageTransformers()` 的裁定：不需要在 bootstrap 成功路径调用。id 级替换已保证幂等，整表清空反而会误删其他来源（宿主/其他扩展）的 transformer
- [x] `loginUi.features` 裁定：**有意设计**。`loginUi` 是单一页面配置，全部字段 last-wins；`features` 遵循同规则（声明即整体替换），保持块内一致。已在 owner doc §4 记录
- [x] 顺带修复同函数内已确认的 contract drift：`...extension.shell` 展开会把 extension-source 的 `profiles` 路由字段泄漏进 resolved runtime `shell`；改为解构剔除 `profiles`（owner doc §4 记录）
- [x] 新增 `resetExtensionBootstrap()`（test/HMR 支持），并在 `index.test.ts` 的 afterEach 调用，使共享模块的测试可在同一测试文件内重跑 bootstrap
- [x] 补测试：连续两次调用 `bootstrapExtensions()` → `loadExtensions` / `resetLanguages` / `registerLanguages` 均只调用一次
- [x] 补测试：同 id 重复注册 → registry 只有一条，`transform` 为新函数，且 `applyPageTransformers` 只执行一次
- [x] 补测试：`resolveShellRuntimeConfig` 不把 `profiles` 泄漏进 `shell`
- [x] `pnpm --filter @nop-chaos/main exec vitest run src/extensions`（18）与 `@nop-chaos/extension-host`（63）全绿

Exit Criteria:

- [x] `bootstrap.test.ts` 中存在对「二次调用复用结果」的显式断言（`loadExtensions`/`resetLanguages`/`registerLanguages` 各 1 次）
- [x] `pageTransformers.test.ts` 中存在重复 id 注册的行为断言（替换 + 不重复执行）
- [x] `docs/design/extension-system.md` §3.4 的契约描述与实现一致
- [x] `pnpm test` 全绿
- [x] owner-doc 更新：`docs/design/extension-system.md` §3.4 已与实现一致；`loginUi.features` 与 `shell.profiles` 合并语义已裁定并记录
- [x] `docs/logs/2026/10-16.md` 已更新

### Phase 4 - 顶层错误边界与包入口消费

Status: completed
Targets: `apps/main/src/main.tsx`、`apps/main/src/components/common/RootErrorBoundary.tsx`、`apps/main/src/styles/themeContract.test.ts`、`apps/main/public/locales/`

- Item Types: `Fix`, `Proof`

- [x] 新增 host 级 `RootErrorBoundary`（薄封装 core `ErrorBoundary`，传全屏 `fallback` + reload 动作），在 `main.tsx` 的 `renderApp()` 中包裹 `<App />`
- [x] 确认 core `ErrorBoundary` API 足够：直接复用其 `fallback` / `onError`，未修改 core 公共契约
- [x] 补充 i18n key：`errors.appCrashTitle` / `errors.appCrashDescription` / `common.reload`（en-US / zh-CN）
- [x] 补测试（`RootErrorBoundary.test.tsx`）：子树抛错时渲染 fallback（含 reload 文案）而非白屏；无错误时正常渲染 children
- [x] `main.tsx` 改为 `import '@nop-chaos/theme-tokens/styles.css'`
- [x] 同步 `themeContract.test.ts`：断言包入口路径 + 显式 `not.toContain` 旧深导入 + 保留注入顺序断言
- [x] 验证样式不变：`pnpm build` 通过，`apps/main/dist/assets/pkg-nop-chaos-theme-tokens-*.css` 含 `data-theme=classic` / `data-theme=glass` 变体
- [x] `pnpm typecheck && pnpm build && pnpm lint && pnpm test` 全绿

Exit Criteria:

- [x] 顶层 ErrorBoundary 有单测覆盖，断言「渲染 fallback」
- [x] `rg "packages/theme-tokens/src" apps/main/src/main.tsx` 零命中
- [x] `themeContract.test.ts` 中不存在指向 `../../../packages/` 相对深导入的字符串断言（并显式断言其不存在）
- [x] 实测主题令牌在 `pnpm build` 产物中生效（`pkg-nop-chaos-theme-tokens` chunk 含 classic/glass 变体 + `table-header-bg` 等 token）
- [x] owner-doc 更新：本 Phase 未改 `AGENTS.md`（Playwright 启动命令条目归 46 计划 Phase 5）；`No owner-doc update required`
- [x] `pnpm test` 全绿
- [x] `docs/logs/2026/10-16.md` 已更新

## Closure Gates

> **关闭条件**：只有本 section 所有条目以及每个 Phase 的 Exit Criteria 全部勾选为 `[x]` 后，才能将 `Plan Status` 改为 `completed`。

- [x] `pnpm generate:extension` 产出的项目可 `pnpm install`（C-1 已修复）
- [x] `pnpm pack:sdk` 可跑通（C-1 已修复）
- [x] 单个畸形 extension 不再导致宿主 bootstrap 失败（C-5 已修复）
- [x] 顶层渲染抛错有可见恢复 UI（C-3 已修复）
- [x] `bootstrapPromise` 复用语义与 owner doc 一致且有测试证明（C-2 已修复）
- [x] `theme-tokens` 通过包入口消费，深导入与固化断言已删除（C-4 已修复）
- [x] 不存在被静默降级到 deferred / follow-up 的 in-scope live defect 或 contract drift
- [x] 受影响的 owner docs 已同步到 live baseline
- [x] 独立子 agent closure-audit 已完成并记录证据
- [x] `pnpm typecheck`
- [x] `pnpm build`
- [x] `pnpm lint`
- [x] `pnpm test`

## Deferred But Adjudicated

### 扩展沙箱隔离（iframe / CSP / ShadowRealm）

- Classification: `out-of-scope improvement`
- Why Not Blocking Closure: 当前 extension 生态处于内部可信分发阶段（`entry` 已强制同源，`load` 仅用于本地联调）。沙箱化需要重新设计 extension API 契约与 `SHARED_MODULE_NAMES` 机制，属独立架构工作，不应在缺陷修复计划内顺手引入。
- Successor Required: `yes`
- Successor Path: 需新开架构决策计划，入口条件是出现真实的第三方不可信 extension 分发需求

### `mergeExtensionMenus` / `hasMenuOverride` 死桩

- Classification: `watch-only residual`
- Why Not Blocking Closure: 两者为导出但未被 app 代码调用，行为等价于「菜单由后端独占」，与当前后端所有权模型一致，不产生运行时影响。
- Successor Required: `yes`
- Successor Path: 46 计划（治理接线阶段做死代码清理时一并裁定删除或接线）

### `@nop-chaos/delta-merge` 未接入 extension 合并

- Classification: `optimization candidate`
- Why Not Blocking Closure: 现有 `runtime.ts` 的 last-wins 合并对当前单层标量配置语义正确；`userMenuItems` 的 delta 语义由 `runtime.ts` 内联的 `applyUserMenuDelta` 实现。`@nop-chaos/delta-merge` 目前仅被 `packages/vite-plugin-prototype-server` 消费，并未接入 extension 合并。统一两套合并模型是架构收敛，不影响当前 contract 成立。
- Successor Required: `yes`
- Successor Path: 46 计划或独立收敛计划，取决于 46 阶段的剩余容量

### `HOST_API_VERSION` 版本不匹配仅告警不跳过

- Classification: `optimization candidate`
- Why Not Blocking Closure: 当前唯一 extension（`extension-demo`）版本匹配，告警路径已生效。在 Phase 2 补全 config 校验后，不兼容 extension 至少会被结构校验拦截；强制的 semantic versioning 需要先确定破坏性变更策略。
- Successor Required: `yes`
- Successor Path: 待确定 extension 破坏性变更策略后开独立计划

## Non-Blocking Follow-ups

- `apps/main` 与根共 39 个未使用依赖的清理（其中含与 `flux-lib/ui` 重复声明的 `class-variance-authority` / `clsx` / `tailwind-merge` / `sonner` / `lucide-react` / `recharts`，存在潜在的重复实例风险）→ 46 计划
- `packages/shared/src/auth/index.ts` 死文件删除、`DEFAULT_NAV_TIMEOUT` 死常量删除 → 46 计划（knip 清理阶段）
- `extension-host-shell-plugin.mjs` 三处字节相同副本收敛为单一来源 → 46 计划（jscpd 阶段）
- `eslint.config.js:219` 的 `packages/ui/src/**` 死 glob → 46 计划

## Closure

Status Note: Phase 1（plugin-bridge 删除残留 + `'plugin'` pageType/`pluginUrl` 契约清理）于 2026-10-16 落地；Phase 2（扩展故障隔离）、Phase 3（bootstrap 幂等契约）、Phase 4（顶层错误边界 + 包入口消费）同批完成。全部四个 Phase 的 Exit Criteria 与 Closure Gates 已逐条勾选，并由独立子 agent 完成 closure audit（先于标记 completed）。审计判定 READY-TO-CLOSE，仅指出两处 plan 文本不准确（delta-merge 归属说明、测试计数），已修正。

Closure Audit Evidence:

- Auditor / Agent: 独立子 agent closure audit（fresh session，2026-10-16），逐条重跑 live 取证，未采信 plan 自身 checkbox
- Evidence:
  - C-1：`rg "plugin-bridge"`（排除 docs/node_modules/dist/.git/lockfile）零命中；`packages/plugin-bridge`、`apps/plugin-demo`、`examples/plugin-demo`、`apps/main/public/plugins`、`scripts/nop-shared-shims/plugin-bridge.js`、ghost tarball 均不存在；`generate-extension.mjs` 模板无 plugin-bridge；`pack-sdk` 5+1 条目无 plugin-bridge；`tsconfig.base.json` 无残留 alias。实跑 `pnpm generate:extension plan45-verify 4181` + `pnpm install` 成功、`pnpm pack:sdk` 成功（6 tarball）。
  - C-4：`rg "pluginUrl"` 零命中；`rg "'plugin'"` 仅 3 处裁定保留（回归测试 + `scope` 字段 + 其消费）；`menu.ts` pageType 为 4 值；`systemMenus.ts` 无 plugins 组。
  - C-5：`loadExtensions.ts` 的 `isShellExtension` 校验 13 个字段；`bootstrap.ts` per-extension try/catch；`ensureStylesheet` 无 selector 插值；`index.test.ts` 10 类畸形 config + setup 抛错 + 无导出均有测试。
  - C-2：`bootstrap.ts` 仅失败时 reset（无 `.finally()`）；`pageTransformers.ts` 同 id 替换；两个 phase 的测试均存在。
  - C-3：`main.tsx` 包裹 `RootErrorBoundary`；`main.tsx:18` 为包入口，`rg "packages/theme-tokens/src"` 零命中；边界有单测。
  - 门禁：`pnpm typecheck`（23/23）、`pnpm test`（22/22，main 528 / shared 177）退出码 0；closure-critical 套件另行 fresh 重跑（extension-host 63、main 30）非缓存全绿。
  - 诚实性：无 in-scope CRITICAL/HIGH defect 被静默降级；4 个 Deferred 项均为真实的 MEDIUM/优化项。

Follow-up:

- 46 计划承接的门禁接线、分析器盲区、未使用依赖清理、文档漂移项
- 本 plan 无 remaining plan-owned work
