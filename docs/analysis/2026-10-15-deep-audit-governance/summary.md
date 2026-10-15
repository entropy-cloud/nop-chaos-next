# 2026-10-15 深度审计报告 — 治理护栏失守与删除残留

> Audit Date: 2026-10-15
> Auditor: 主 agent + 6 个并行 explore 子 agent
> Scope: 代码规范、架构边界、样式系统、路由权限、扩展系统、测试质量、文档准确性
> Verification: 所有 CRITICAL / HIGH 结论均已由主 agent 逐条 grep / read / 执行验证

## 审计方法

7 个并行审计维度，每维度独立取证：

| 维度       | 方法                                                               |
| ---------- | ------------------------------------------------------------------ |
| 代码规范   | grep 命名/导入/React 模式；逐文件确认                              |
| 架构边界   | 逐包 grep import 方向 + 执行仓库自带分析器                         |
| 样式系统   | 读三层 Tailwind 配置 + 全部 CSS 变量文件                           |
| 路由权限   | 读 AppRoutes / RouteRenderer / pageRegistry / AppShell / authStore |
| 扩展系统   | 读 loadExtensions / runtime / pageTransformers / bootstrap         |
| 测试质量   | 统计测试文件 vs 源文件；读 vitest/playwright 配置                  |
| 文档准确性 | 逐条比对 docs 声明与 live code                                     |

主 agent 随后独立复核，并对 4 个仓库自带门禁实跑验证退出码。

## 审计完整性声明：已撤回的误报

本轮审计出现 1 个 CRITICAL 级**误报**，在此显式记录以免后续 agent 重复踩坑：

- **误报**：「`packages/ui/src/` 不存在，43 个文件依赖的 UI 包源码缺失，属 CRITICAL」
- **实际**：`@nop-chaos/ui` 的真实位置是 `flux-lib/ui/`（`flux-lib/ui/package.json` → `"name": "@nop-chaos/ui"`），已在 `pnpm-workspace.yaml:5` 的 `flux-lib/*` glob 中正确注册。`packages/ui/` 仅保留 README.md 指针，`packages/ui/README.md:3` 自身即写明「This package lives at `flux-lib/ui/`」。
- **真实影响**：仅 `eslint.config.js:219` 的 `packages/ui/src/**/*.{ts,tsx}` glob 是死配置（低优先级清理项）。

误报根因：审计子 agent 仅凭目录路径判断，未交叉验证 workspace 注册表。**教训：判断包是否缺失必须以 `pnpm-workspace.yaml` + `package.json#name` 为准，不能凭目录形态。**

---

## 一、总体结论

**架构内核健康，治理外壳失守。**

分层契约、bundle 拓扑、React 单例、设计令牌全部通过机器验证：

| 契约                                      | 结果 | 证据                                                                      |
| ----------------------------------------- | ---- | ------------------------------------------------------------------------- |
| `packages/shared` 不依赖任何 workspace 包 | PASS | 0 处 `@nop-chaos` import，仅 `import type { ComponentType } from 'react'` |
| `flux-lib/ui` 不依赖 core / main          | PASS | 0 处 `@nop-chaos` import                                                  |
| `packages/core` 不依赖 main               | PASS | 仅 `@nop-chaos/shared` + `@nop-chaos/ui`                                  |
| workspace 包无循环                        | PASS | `analyze:imports` → `Workspace cycles: none`                              |
| bundle 分层无违规                         | PASS | `analyze:chunks` → `Layer violations: none`                               |
| React 单例                                | PASS | `check-main-external-runtime-deps` → `Violations: none`                   |

但**四个治理门禁全部飘红且不在 CI 中**，导致一批「删除残留」长期无人发现。

### 门禁实际状态（主 agent 实跑退出码）

| 门禁                                                     | 退出码 | 在 CI 中       |
| -------------------------------------------------------- | ------ | -------------- |
| `typecheck` / `build` / `lint` / `test` / `format:check` | —      | 是             |
| `audit:knip`                                             | **1**  | **否**         |
| `check:duplicates`（jscpd）                              | **1**  | **否**         |
| `check-i18n-singleton-boundaries`                        | **1**  | **否**         |
| `check-oversized-code-files`                             | **1**  | **否**         |
| `analyze:imports` / `analyze:chunks`                     | 0      | 是（build 内） |
| `verify-no-src-artifacts`                                | 0      | 是（lint 内）  |

CI (`.github/workflows/ci.yml`) 实际只跑：Typecheck、Build、Lint、Test、Format Check 五步。

### 附带发现：`format:check` 在 HEAD 上即已失败

审计过程中为确认改动安全性，在 `HEAD`（`a43e45f`）的独立 worktree 上运行 prettier 检查，结果：

```
[warn] Code style issues found in 293 files. Run Prettier with --write to fix.
```

即**仓库已提交的代码本身不符合其自有 `.prettierrc`**（`printWidth: 100`）。抽查确认差异为纯格式化（如 `AppShell.tsx` 中一行 118 字符的 JSX 被拆为多行；`graalvm/proxy-config.json`、`tools/verdaccio/config.yaml` 仅补末尾换行）。

推论：CI 的 Format Check 步骤在 HEAD 上应为红色。这与「四个自定义门禁飘红且未接线」属于同一类问题 —— 已存在的红状态长期未被处理。

**注意**：本次审计未修改任何被 prettier 格式化的文件。修复该问题需要全仓 `prettier --write`，属独立变更，应单独提交并单独评审，理由与执行方式记录在 `docs/plans/46-governance-gate-wiring-and-docs-drift-plan.md` 的 Phase 1。

**这是本仓库最大的系统性问题：不是某一处写错了，而是质量护栏没有接线。** 一个删除操作留下 19 处引用、四个门禁持续失败数月，都因为没有任何机制在合入路径上拦截。

---

## 二、CRITICAL / HIGH 发现

### C-1 `plugin-bridge` 删除残留：19 处引用，2 个命令已崩溃

`packages/plugin-bridge` 目录不存在（`ls` 确认），但引用遍布构建链与文档。

**已验证的断链命令：**

| 位置                                     | 症状                                                                                                                     |
| ---------------------------------------- | ------------------------------------------------------------------------------------------------------------------------ |
| `scripts/generate-extension.mjs:125,138` | `pnpm generate:extension` 产出无法 `pnpm install` 的项目（`ERR_PNPM_WORKSPACE_PKG_NOT_FOUND`）。AGENTS.md 明确推荐此命令 |
| `tools/pack-sdks.mjs:69-70`              | `pnpm pack:sdk` 崩溃，`cwd` 指向不存在目录 → ENOENT                                                                      |

**其他残留：**

| 位置                                                                                             | 性质                                                                                                                                              |
| ------------------------------------------------------------------------------------------------ | ------------------------------------------------------------------------------------------------------------------------------------------------- |
| `tsconfig.base.json:22-23`                                                                       | 残留 path alias。AGENTS.md:132 指示 agent「只使用 tsconfig.base.json 中声明的别名」→ 照做即产出坏代码                                             |
| `tools/setup-extension.mjs:185,389`                                                              | 向生成的 extension 注入幽灵 peerDep `'@nop-chaos/plugin-bridge': '*'`                                                                             |
| `scripts/check-sdks.mjs:24`                                                                      | preinstall 门禁硬依赖 `nop-chaos-plugin-bridge-0.1.0.tgz`；仅因 `examples/extension-demo-external/sdks/` 里躺着 8 月的 2,246 字节残留产物才能通过 |
| `scripts/verify-imports.mjs:34`                                                                  | 断言 `getPluginBridge` 从已删除包导出                                                                                                             |
| `tools/nop-shared-shims/plugin-bridge.js`                                                        | 死 SystemJS shim                                                                                                                                  |
| `scripts/main-bundle-utils.mjs:413,553`                                                          | 死 `pkg-plugin-bridge` chunk 规则                                                                                                                 |
| `apps/main/public/plugins/plugin-demo.system.js`、`apps/main/public/nop-shared/plugin-bridge.js` | 陈旧 plugin demo 产物仍在随包发布                                                                                                                 |
| `README.en.md:63`                                                                                | 列出 `plugin-bridge/`                                                                                                                             |
| `tailwind.config.ts:10`、`eslint.config.js:223`                                                  | 引用已删除的 `examples/plugin-demo/src/**`                                                                                                        |

**根因**：`docs/plans/33-remove-plugin-support-plan.md:2` 标记 `Plan Status: completed`，`docs/design/extension-system.md:174` 断言「plugin 机制已整体移除」。但 closure audit 只核对了主代码，未核对构建脚本、生成器、preinstall 门禁与发布产物。

**同源残留**：`'plugin'` pageType 仍活在 `packages/shared/src/types/menu.ts:9`、`packages/shared/src/utils/menuConfig.ts:66,75,105`、`packages/e2e-shared/src/MockAuthAdapter.ts:104,297`。这是 AGENTS.md:162 与 `overview.md:44,118`「4 种 pageType」表述错误的根因。

### C-2 `bootstrapPromise` 实现违背文档明文契约

`docs/design/extension-system.md:222-228` 明文承诺「成功后保留已完成结果，避免重复应用语言、主题、样式和 builtin page 注册」。

实际 `apps/main/src/extensions/bootstrap.ts:257-260`：

```ts
})().finally(() => {
  bootstrapPromise = null   // 成功与失败都执行
})
```

已验证 `:222-224` 有复用分支，但 `.finally()` 无条件置 null。成功后二次调用会重跑整条流水线。

**叠加放大**：`pageTransformers.ts` 的 `registerPageTransformer` 无重复 id 检查，app 代码从不调用 `clearPageTransformers()`（grep 确认仅测试调用）。`cache.ts:72-82` 的 `withPageCache` 深拷贝缓存 schema，因此每次导航都在新克隆上重跑 transformer —— 非幂等 transformer 会重复生效。

`bootstrap.test.ts` 中 0 处 `bootstrapPromise` 引用，该契约无任何测试覆盖。

### C-3 顶层无 ErrorBoundary

`ErrorBoundary` 全仓仅 `RouteRenderer.tsx:94` 一处使用。已验证 `main.tsx:52-61`：

```tsx
ReactDOM.createRoot(document.getElementById('root')!).render(
  <QueryClientProvider ...><I18nextProvider ...><HashRouter>
    <App />
```

无任何边界包裹。路由注册阶段（`AppRoutes.tsx` 的 `flattenMenus` 处理畸形菜单数据）抛错 = 整站白屏且无恢复路径。

注：`docs/plans/05-deep-audit-fix-plan.md` 的 P0-2「RouteRenderer 无 Error Boundary」已修，但顶层边界从未被列入。

### C-4 跨包深导入绕过入口，且被测试固化

`apps/main/src/main.tsx:18`：

```ts
import '../../../packages/theme-tokens/src/styles.css';
```

`packages/theme-tokens/package.json:16-21` 已正确导出 `"./styles.css" → "./dist/styles.css"`，但**全仓无任何一处使用该入口**。

更关键的是该违规路径被测试写死断言 —— `apps/main/src/styles/themeContract.test.ts:22`：

```ts
expect(mainEntry).toContain("import '../../../packages/theme-tokens/src/styles.css';");
```

`:24` 还断言了它与 `@nop-chaos/ui/styles.css` 的相对位置。修复必须同步改测试。

**为何门禁漏掉**：`scripts/analyze-main-package-graph.mjs:151` 要求 specifier 同时满足 `includes('/src/')` **且**以 workspace 包名开头。相对路径永不匹配 `detectPackageName`（`:63-71`），因此 `:163` 打印的 "Cross-package src deep imports: none" 弱于其字面含义。已实测确认该门禁在存在此 import 时仍报 none。

同类低危：`tailwind.config.ts:2-3` 越过 `@nop-chaos/tailwind-preset` 自身 exports，并反向 import `./apps/main/src/styles/...`，与 `apps/main/tailwind.config.ts:1` 形成 root ↔ app 配置级循环。

### C-5 扩展校验缺口：单个畸形扩展可拖垮整个宿主

`packages/extension-host/src/loadExtensions.ts:16-59` 的 `isShellExtension()` 仅校验 `id`、`setup`、`supportedLanguages`、`themes`。**不校验** `styles`、`builtinPages`、`pageTransformers`、`i18nResources`、`languages`、`userMenuItems`、`order`、`profiles`、`minHostApiVersion`。

但 `apps/main/src/extensions/bootstrap.ts` 无保护地遍历这些字段：

- `:155` `for (const style of extension.styles ?? [])`
- `:169` `registerBuiltinPages(...)`
- `:174` `for (const registration of extension.pageTransformers)`
- `:183` `for (const resource of extension.i18nResources ?? [])`

非数组真值（如 `styles: {}`）→ `TypeError: ... is not iterable`。

**关键在于失败边界错位**：`applyExtensionDefinitions` 运行在 `loadExtensions()` 的 per-source `try/catch` **之外**，也未被 `bootstrapExtensions()` 包裹（`:226-256`），因此 rejection 传播至 `main.tsx:99-108`，渲染 bootstrap fallback —— 整个宿主起不来，而非「跳过这个坏扩展继续」。

`applyExtensionI18nResources`（`bootstrap.ts:181-187`）同样无 try/catch。

这直接违反 `docs/design/extension-system.md` 中「单个扩展失败不阻塞宿主」的设计意图。

### C-6 README 26 处死链，项目树与端口均失真

`README.md` / `README.en.md` 全部文档链接指向 `docs/` 重组前的旧路径：

| 失效链接                                                  | 正确目标                                          |
| --------------------------------------------------------- | ------------------------------------------------- |
| `docs/15-extension-system.md`                             | `docs/design/extension-system.md`                 |
| `docs/01-dashboard.md` ~ `docs/06-layout-settings.md`     | `docs/design/*`                                   |
| `docs/22-extension-generator.md`                          | `docs/examples/extension-generator.md`            |
| `docs/00-index.md`                                        | `docs/index.md`                                   |
| `docs/07-mock-data.md`                                    | `docs/references/mock-data.md`                    |
| `docs/09-style-interaction-guidelines.md`                 | `docs/references/style-interaction-guidelines.md` |
| `docs/16-backend-integration.md`                          | `docs/design/backend-integration.md`              |
| `docs/08-plugin-dev-guide.md`、`docs/05-plugin-system.md` | 已删除（plugin 移除）                             |

其他失真：项目树同时列出 `packages/ui/`（空壳）与 `flux-lib/ui/`；端口写 `http://localhost:5173`，实际 `apps/main/vite.config.ts:73,110` 为 `4173`。

README 是公开入口，当前文档链接 100% 失效。

---

## 三、MEDIUM 发现（择要）

### 架构

- **文件级循环依赖 2 处**（两个 chunk 分析器都看不见，因为 chunk 内循环不产生 chunk 间边）：
  - `apps/main/src/services/http.ts:16` ↔ `apps/main/src/services/authApi.ts:4` —— 真实值级循环，当前仅靠双方都是函数声明提升而侥幸可用
  - `packages/delta-merge/src/mergeArray.ts:1` ↔ `mergeProperty.ts:1` —— 互递归拆成两个模块
- **未使用依赖 39 个**：`apps/main` 12 个运行时依赖（`class-variance-authority`、`clsx`、`tailwind-merge`、`cmdk`、`vaul`、`yaml` 等，均与 `flux-lib/ui` 重复声明）+ 根 27 个 devDependencies。其中 `sonner` / `lucide-react` / `recharts` 处于同一区块，正是 `docs/design/main-bundle-dependency-spec.md` 禁止的重复实例风险源 —— 因从未 import 才未被 `check-main-external-runtime-deps` 捕获。
- **`delta-merge` / `vite-plugin-prototype-server` 类型/运行时错配**：`exports` 中 `"types": "./src/index.ts"` 而 `"default": "./dist/index.js"`，而 `tsconfig.build.json` 确实生成了 `dist/index.d.ts`。`docs/design/package-exports-spec.md:31-56` 只认可 `"types": "./dist/index.d.ts"`。
- **发布元数据缺 `private: true`**：`core`、`e2e-shared`、`extension-host`、`vite-plugin-prototype-server`、`delta-merge` 五个包可被误发布。
- **`examples/extension-demo` 未声明 `i18next`**（仓库自带 checker 已在报，exit 1）。
- **死文件**：`packages/shared/src/auth/index.ts` 无人 import（`shared/src/index.ts:57-70` 直接从 `./auth/config` 与 `./auth/tokenManager` 重导出）；`packages/e2e-shared/src/types.ts:5` `DEFAULT_NAV_TIMEOUT` 零引用。

### 路由与权限

- `AppShell.tsx:94` 无条件拉菜单，`AppRoutes.tsx:91` 已按 auth 门控 → 重复请求。`AppShell` 与 `AppRoutes` 各自独立重算 `sortMenus → filterMenusByRoles → flatten`，存在漂移风险。
- **双 token 存储 desync**：`authStore.ts` 将 token 持久化到 sessionStorage 并同步到 managed token storage（`syncManagedAuthTokens:58-72`）。`http.ts:87` 的 `clearTokens` 只清 managed storage，持久化副本仍在。
- **后台 401 不跳转**：`http.ts:89-91` 的 `onUnauthorized` 调 `logout()` 但不导航，用户需交互后才回到登录页。
- **bootstrap 挂起无限白屏**：`AppRoutes.tsx:141,153` 的 `bootstrapPending` 无超时与错误态。
- `pageRegistry.tsx:45` 的 `contributedBuiltinPageRegistry` 是模块级可变单例，无清理机制（HMR / 测试污染）。

### 规范偏离

- **导入分组违规 10 处**：`layoutStore.ts:1`、`services/http.ts:1`、`menuApi.ts:1-3`、`pageApi.ts:1-3`、`dictApi.ts:1`、`authApi.ts:3-4`、`schemaAsset.ts:2` 等将相对导入置于 workspace / 第三方之前。
- **`useCallback`/`useMemo` 79 处**：`useFlowEditorActions.ts` 单文件 12 个 `useCallback`，`useFlowHistory.ts` 5 个。AGENTS.md 明确「Do not add useCallback or useMemo by default」。
- **`useFlowEditorState.ts:125-206`** 两处 `eslint-disable react-hooks/set-state-in-effect`，其中 `:196-206` 的选中态清理可用渲染期派生替代。
- **服务文件命名偏离 5 处**：`confirm.ts`、`schemaAsset.ts`、`nopRpcResolver.ts`、`http.ts`、`httpBlob.ts` 未遵循 `{name}Api.ts`。
- **`cn()` 使用极不均衡**：`apps/main` 仅 3 个文件从 `@nop-chaos/ui` 导入 `cn()`，57+ 文件用模板字符串手工拼接条件类名。

### 样式系统

- 硬编码颜色：`flux-dashboard-view.css:147` `#fff`；`extensions/demo/sunrise.css:44,90` 硬编码渐变色。
- 任意值散落：`w-[10rem]`、`min-w-[15rem]`、`h-[calc(100vh-10rem)]`、`h-[23rem]`、`w-[30rem]` 等重复魔数未提升为 token。
- 自定义组件 **0 处 `data-slot`**（AGENTS.md 与 flux 规范均要求 `data-slot` 作为稳定 CSS 钩子）。
- Card 类组件重复实现：`MetricCard`、`SummaryCard`、`EventsCard`、`ComposedChartCard`、`FlowNodeCard` 均自建卡片，未复用 `@nop-chaos/ui` Card 原语。

### 测试

- **零测试区域**：`packages/ui`（全部）、`ThemeSwitcher`、`useTheme`、登录页、dashboard 及图表组件、`packages/core` 的 `TopBar`/`MainLayout`/`TabsBar`/`Sidebar`。
- **`loadExtensions.ts` 核心失败路径完全无直接测试**：超时、SystemJS 导入失败、`setup()` 抛错、profile 过滤、`resolveExtensionExport` 分支。
- **14/41 个 E2E 文件含 skip**，多数 flux spec 用 `test.skip(getEngineType() !== 'flux')`，标准 CI 下永不执行。
- **诊断脚本混入测试目录**：`diagnostic.spec.ts`、`check-live.spec.ts`、`check-live2.spec.ts`、`check-btn-pos.spec.ts`、`dump-selection-loading.spec.ts`、`tmp-react-306.spec.ts`。
- **无 coverage threshold** 配置。
- **`authBootstrapState` 模块级单例**（`useAuth.ts:26`）跨测试文件串味。

### 文档漂移

| 位置                                                | 声明                                                        | 实际                                                                                                                                             |
| --------------------------------------------------- | ----------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------ |
| `AGENTS.md:8,47,126`                                | `packages/ui` 是含源码的包                                  | 仅 README 指针；真实位置 `flux-lib/ui/`                                                                                                          |
| `AGENTS.md:43-51`                                   | 列 3 个共享包                                               | 遗漏 8 个 workspace 包 + `flux-lib/*` 整层                                                                                                       |
| `AGENTS.md:162`、`overview.md:44,118`               | 4 种 pageType                                               | 5 种（`'plugin'` 仍在，见 C-1）                                                                                                                  |
| `AGENTS.md:169`                                     | token 在 `apps/main/src/styles/index.css`                   | 在 `packages/theme-tokens/` + `flux-host-token-extension.css`；`index.css` 只是工具类                                                            |
| `styling-system-specification.md:173,386,523`       | `darkMode: ['class','.dark']`                               | `packages/tailwind-preset/src/index.ts:143` = `['selector','[data-mode="dark"]']`，且代码注释明确旧方案「never activated by any host code path」 |
| `styling-system-specification.md:246`               | 工具类 `.meta_text`                                         | 全仓不存在；实际是 `.eyebrow-text`（`index.css:178`）                                                                                            |
| `styling-system-specification.md:222`               | Google Fonts preconnect + preload                           | `apps/main/index.html` 无任何 Google Fonts link                                                                                                  |
| `styling-system-specification.md:562`               | `docs/09-style-interaction-guidelines.md`                   | 实际 `docs/references/style-interaction-guidelines.md`                                                                                           |
| `extension-system.md:131,180`                       | `apps/main/src/extensions/loadExtensions.ts` / `runtime.ts` | 实际在 `packages/extension-host/src/`，且与该文档自身 §9 表（`:557,559`）矛盾                                                                    |
| `extension-system.md:34-62`                         | `ShellExtension` 类型片段                                   | 遗漏 `minHostApiVersion`、`profiles`、`supportedLanguages`、`i18n`、`pageTransformers`                                                           |
| `extension-system.md:18,168,317`、`overview.md:100` | 「插件清单声明」「合并菜单和插件清单」                      | 与同文档 `:174`「plugin 机制已整体移除」自相矛盾；`ShellExtension` 无 `plugins` 字段                                                             |
| `package-exports-spec.md:23-55`                     | Strategy A/B 覆盖全部包                                     | 遗漏 `e2e-shared`、`extension-dev`、`delta-merge`（第三种模式）；全文未说明 ui 在 `flux-lib/ui`                                                  |
| `overview.md:120-121`                               | `MenuItem` 片段                                             | `schemaPath?: string` 重复声明两次；遗漏 `badge`、`pluginUrl`、`sort`                                                                            |
| `docs/logs/index.md:11-21,74-91`                    | `flux-sync/{year}/` 结构 + 索引到 10-11                     | 实际为扁平 `docs/logs/flux-sync/{month}-{day}.md`；索引缺 10-13 / 10-14 / 09-09                                                                  |
| `docs/index.md`                                     | 导航                                                        | 0 死链，但遗漏 9 个 bug、6 个 testing 指南、15 个 plan、14 个 skill、3 个 design 文档、3 个目录                                                  |

---

## 四、门禁自身缺陷

即使把四个红门禁接进 CI，当前配置也无法收敛：

| 门禁                             | 缺陷                                                                                                                                                                                                                                                                          |
| -------------------------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `check:duplicates`               | `.jscpd.json:3-4` `threshold: 0` 对活仓库不可达成 → 已红 23 个 clone（654/32,231 行，2.03%）。要么调到可达成基线，要么修 clone；现状零信号。另外扫描范围是 `packages/ apps/ examples/`，**排除 `flux-lib/`**（最大包无重复检测）                                              |
| `audit:knip`                     | `knip.json:19` 把 `flux-lib/*` 每个源文件当 entry → 最大的包（76 tsx / 8,634 行）零死代码分析；`packages/extension-dev` 只有 `.mjs`，`src/**/*.{ts,tsx}` pattern 无匹配 → 整包不可见                                                                                          |
| `analyze-main-package-graph.mjs` | 深层 import 规则要求 `/src/` **且** workspace 包名前缀 → 相对路径逃逸、`.js` 后缀、`node <相对路径>` shell 调用全部漏检（见 C-4）                                                                                                                                             |
| 循环检测                         | 两个分析器都不解析相对 specifier 成模块图 → 文件级循环（C-01/C-02 双双漏检）。`analyze:chunks` 只能观察 chunk 间边                                                                                                                                                            |
| ESLint 边界                      | `eslint.config.js:129` 是唯一的 `no-restricted-imports`，仅列 4 个 React 19 legacy API。无 `import/no-restricted-paths`，因此 `pnpm lint` 不强制分层。`max-lines: 700` 用 `skipBlankLines/skipComments`，故 `debug.ts`（876 物理行）过 lint 却挂 `check-oversized-code-files` |

## 五、重复代码热点

`jscpd` 23 个 clone 中信噪比最高者：

| 位置                                                                                                                      | 行数     |
| ------------------------------------------------------------------------------------------------------------------------- | -------- |
| `extension-host-shell-plugin.mjs` 在 `tools/` + 两个 example 中**字节完全相同**（md5 `384420673424ff3bf65e5279747d569d`） | 383      |
| `packages/theme-tokens/src/styles.css` 自克隆（`:191/:324/:391` 等 7 处）                                                 | ~79      |
| `apps/main/src/styles/flux-host-token-extension.css`（`:9/:67`、`:38/:96`）                                               | 28       |
| `master-detail/[id]/components/{Addresses,Logistics,Items}Section.tsx` 三份                                               | 39       |
| `pages/errors/{403,404,500}.tsx` 三份                                                                                     | ~11 each |
| `services/http.ts:270` vs `:340`                                                                                          | —        |

## 六、建议执行顺序

**第一梯队（阻断性，恢复已断命令 + 消除整站白屏路径）**

1. 清除 `plugin-bridge` 19 处残留 → 恢复 `generate:extension` 与 `pack:sdk`
2. 补顶层 ErrorBoundary
3. `bootstrap.ts` 改 `.catch()` 而非 `.finally()` + 补幂等测试
4. 扩展配置校验补全 + `applyExtensionDefinitions` 加 per-extension 故障隔离

**第二梯队（护栏接线，让后续修复可持续）**

5. 四个红门禁接入 CI；修 jscpd threshold；修 knip 配置盲区
6. 修 `analyze-main-package-graph` 相对路径解析；补文件级循环检测
7. 清理 39 个未使用依赖

**第三梯队（一致性）**

8. `main.tsx:18` 改用包入口 + 同步更新 `themeContract.test.ts:22,24`
9. 修正文档：AGENTS.md 路径与 pageType 数量、darkMode 机制、README 死链、overview 片段
10. 补关键路径测试（扩展加载失败、主题切换、登录页）

---

## 关联计划

- `docs/plans/45-plugin-residue-and-runtime-fault-isolation-plan.md` —— 承接第一、二梯队中与缺陷/契约漂移相关的部分
- `docs/plans/46-governance-gate-wiring-and-docs-drift-plan.md` —— 承接门禁接线与文档漂移
- `docs/plans/33-remove-plugin-support-plan.md` —— C-1 的上游计划，标记 completed 但 closure audit 漏检构建链残留
