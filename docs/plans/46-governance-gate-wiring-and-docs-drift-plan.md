# 46 Governance Gate Wiring And Docs Drift Closure Plan

> Plan Status: completed
> Last Reviewed: 2026-10-16
> Source: docs/analysis/2026-10-15-deep-audit-governance/summary.md
> Related: docs/plans/45-plugin-residue-and-runtime-fault-isolation-plan.md

## Purpose

把四个飘红且未接线的治理门禁纳入 CI 并使其可收敛，同时修正 owner docs 与 live baseline 之间的漂移。目标是让「一次删除留下 19 处引用、四个门禁持续失败数月」这类问题在合入路径上被自动拦截，而不是依赖人工审计发现。

## Current Baseline

**已成立的事实：**

- 仓库已有 7 个自定义门禁脚本，其中 3 个已被接线：`verify-no-src-artifacts`（在 `lint` 中）、`analyze:imports` + `analyze:chunks`（在 `apps/main` 的 `build` 中）、`check-main-external-runtime-deps`（手动）。
- CI (`.github/workflows/ci.yml`) 跑 5 步：Typecheck、Build、Lint、Test、Format Check。
- 架构契约本身健康：workspace 无循环、bundle 无分层违规、React 单例成立。

**已确认的 gap（本计划 scope）：**

- GAP-1：`audit:knip`、`check:duplicates`、`check-i18n-singleton-boundaries`、`check-oversized-code-files` 四个门禁退出码均为 1，且都不在 CI 中。
- GAP-2：`check:duplicates` 的 `.jscpd.json` `threshold: 0` 对活仓库不可达成 → 门禁恒红，零信号。
- GAP-3：`knip.json:19` 把 `flux-lib/*` 每个源文件当 entry → 最大的包零死代码分析；`packages/extension-dev` 只有 `.mjs` → 整包不可见。
- GAP-4：`analyze-main-package-graph.mjs:151` 的深层 import 规则漏检相对路径逃逸（该盲区已在 45 计划 Phase 4 被实际触发）。
- GAP-5：无文件级循环检测 → `http.ts` ↔ `authApi.ts`、`mergeArray.ts` ↔ `mergeProperty.ts` 两处真实循环不可见。
- GAP-6：无 ESLint 分层规则 → `pnpm lint` 不强制 package 边界。
- GAP-7：README 26 处死链 + 项目树失真 + 端口错误。
- GAP-8：AGENTS.md / overview.md / styling spec / extension-system.md / package-exports-spec / logs index 存在 owner-doc drift。
- GAP-9：`format:check` 在 HEAD 上即已失败（293 个文件不符合仓库自有 `.prettierrc` 的 `printWidth: 100`），CI Format Check 步骤应为红。已用 `HEAD`（`a43e45f`）的独立 worktree 验证。

## Goals

- 四个门禁全部接入 CI，且全部为绿（可达成状态，而非恒红）。
- `check:duplicates` 的 threshold 改为可达成基线，使门禁重新具备信号。
- `knip` 能看见 `flux-lib/ui` 与 `.mjs` 包。
- 深层 import 检测能捕获相对路径逃逸。
- 具备文件级循环检测能力。
- owner docs 与 live baseline 一致：新读者按 AGENTS.md / README 能找到正确路径与正确契约。

## Non-Goals

- 不修复 45 计划 scope 内的缺陷（plugin 残留、ErrorBoundary、bootstrap 幂等、扩展校验、深导入本身）。
- 不做样式系统整改（`data-slot` 缺失、`cn()` 使用率、硬编码颜色、任意值提取）。
- 不补测试覆盖缺口（登录页、主题切换、dashboard、loadExtensions 失败路径 —— 后者已在 45 计划）。
- 不做代码规范整改（导入分组、`useCallback` 密度、服务文件命名）。
- 不重构 `http.ts` ↔ `authApi.ts` 循环本身（只补检测能力，让它可见）。

## Scope

### In Scope

- 四个红门禁接入 CI + 配置修正使其可收敛。
- `analyze-main-package-graph.mjs` 相对路径逃逸检测修复。
- 文件级循环检测能力。
- ESLint 分层规则（package 边界）。
- 39 个未使用依赖清理。
- 死代码清理（`packages/shared/src/auth/index.ts`、`DEFAULT_NAV_TIMEOUT`、`extension-host-shell-plugin.mjs` 三份副本）。
- README / AGENTS.md / design docs / logs index 的 owner-doc drift 修正。

### Out Of Scope

- 任何功能变更或行为变更。
- 45 计划 Phase 1 会触碰的 `plugin-bridge` 残留（由 45 负责清理，本计划不在同文件上并行改动）。

## Execution Plan

### Phase 1 - 门禁可收敛化

Status: completed
Targets: `.prettierignore`、`.jscpd.json`、`knip.json`、`apps/main/package.json`、根 `package.json`、`examples/*/package.json`、`scripts/check-file-cycles.mjs`

- Item Types: `Fix`, `Decision`

- [x] **全仓 `prettier --write`**（作为独立提交 `6da1e81`，不与本计划其他 Phase 混提）使 `format:check` 恢复为绿。**决策**：`flux-lib/` 加入 `.prettierignore`——它是 `scripts/sync-flux-lib.sh` 从兄弟项目 nop-chaos-flux 同步的 vendor 代码，格式归上游所有（上游自身也 prettier-unclean），宿主不应改写；其余 283 个仓库自有文件执行 `prettier --write`
- [x] 采用第 1 项（归一化）而非修改 `.prettierrc`；`.prettierrc` 保持 `printWidth: 100`，与上游一致
- [x] `.jscpd.json`：`threshold` 从 `0` 调整为可达成基线 `1.5`（当前实际 0.85%，基线随治理推进下调）；`ignore` 增加 `**/sdks/**` 与 vendored 的 `examples/extension-demo-external/extension-host-shell-plugin.mjs`
- [x] 处置高信噪 clone：删除 stale 的 `examples/extension-demo/extension-host-shell-plugin.mjs`（其 vite.config 早已改从 `../../tools/` 导入，本地副本是残留）→ 克隆率 2% 降至 0.85%。保留的 `theme-tokens` CSS 自克隆与 `master-detail` 三分支 section 属结构性，由 baseline 容纳
- [x] `knip.json` 重写：根 workspace 增加 `scripts/**`/`tools/**`/`prototypes/**`/`*.config.*` entry（脚本经 execFileSync/dynamic 消费，此前不可见）；`packages/*` entry 增加 `src/index.mjs`（覆盖 `.mjs` 的 extension-dev）；`flux-lib/**` 加入 ignore（vendor，同 prettier 决策）；启用 `ignoreExportsUsedInFile`
- [x] 处理 `audit:knip`：删除死文件 `packages/shared/src/auth/index.ts`、死常量 `DEFAULT_NAV_TIMEOUT`、一次性脚本 `tests/e2e/tmp-repro-react-306.mjs`、机器绝对路径的本地 scratch 脚本 `scripts/dev-mock-walkthrough.mjs` 与 `scripts/verify-upstream-fixes.mjs`；根与 apps/main 及 examples 的未使用依赖见 Phase 4；加 `"prepare": "husky"` 修正 husky 接线（此前无 prepare，钩子未随 install 安装）
- [x] `examples/extension-demo/package.json` 补声明 `react-i18next: 17.0.4` 与 `i18next: 26.0.5`（dev + peer），`check-i18n-singleton-boundaries` 退出码归零
- [x] 拆分超出 700 行的文件：`scripts/main-bundle-utils.mjs`（749）→ `main-bundle-package-graph.mjs`（386）+ `main-bundle-chunk-names.mjs`（369）+ barrel；`packages/e2e-shared/src/debug.ts`（878）→ `debugFlux.ts`（287）；`FluxAdapter.ts`（771）→ `fluxReadiness.ts` + `fluxTableOps.ts`（基类链）；`extension-host/src/index.test.ts`（753）→ `runtime.test.ts`。剩余 6 个 500-700 行 WARN 文件裁定容纳（见 Deferred）
- [x] 确认四门禁（+ 新增 file-cycles）均退出 0

Exit Criteria:

- [x] `pnpm format:check` 退出码为 0
- [x] `pnpm audit:knip`、`pnpm check:duplicates`、`node scripts/check-i18n-singleton-boundaries.mjs`、`node scripts/check-oversized-code-files.mjs` 四者退出码均为 0
- [x] `.jscpd.json` 当前克隆率（0.85%）低于所设 threshold（1.5%）。**决策**：`flux-lib/` 按 vendor 处理，未纳入 jscpd 扫描路径（与 prettier/knip 的 vendor 决策一致），理由记于本 Phase
- [x] `knip` 不再零命中：`packages/extension-dev`（`.mjs`）与根 scripts/tools 均被分析；`flux-lib/**` 按 vendor 整体 ignore（决策理由同上）
- [x] `docs/logs/2026/10-16.md` 已更新

### Phase 2 - 门禁接入 CI

Status: completed
Targets: `.github/workflows/ci.yml`、`package.json`、`AGENTS.md`

- Item Types: `Fix`, `Proof`

- [x] CI 新增 `governance` job（`name: Governance Gates`），运行 `pnpm audit:governance`；非 `continue-on-error`
- [x] 门禁不需要 `pnpm build` 产物（knip/jscpd/文件级脚本都直接分析源码），job 独立
- [x] `package.json` 新增聚合脚本 `audit:governance`（knip + jscpd + i18n-singleton + oversized + file-cycles）
- [x] `AGENTS.md` 的 Root Commands 登记 `pnpm audit:governance`
- [x] 验证捕获能力：临时在 `packages/core/src/__boundary_probe.ts` 注入 `import ... from '@nop-chaos/main'` → `eslint` 报 `no-restricted-imports`；临时在 `apps/main/src/__analyzer_probe.ts` 注入相对深导入 → `analyze:imports` 报 `@nop-chaos/main -> @nop-chaos/theme-tokens`；两处探针均已回滚

Exit Criteria:

- [x] `.github/workflows/ci.yml` 中 `governance` job 存在且非 continue-on-error
- [x] `pnpm audit:governance` 本地一次跑完五个门禁（退出码 0）
- [x] 故意违规注入实验证据已记录（见上）
- [x] `AGENTS.md` 已登记新脚本
- [x] `docs/logs/2026/10-16.md` 已更新

### Phase 3 - 分析器盲区修复

Status: completed
Targets: `scripts/analyze-main-package-graph.mjs`、`scripts/check-file-cycles.mjs`（新增）、`eslint.config.js`、`package.json`

- Item Types: `Fix`, `Proof`

- [x] 修复 `analyze-main-package-graph.mjs` 深层 import 规则：新增 `resolveWorkspacePackageForPath`，对相对 specifier 解析出所属 workspace 包；能报出 `main.tsx` 式的相对逃逸（已用 `apps/main/src/__analyzer_probe.ts` 验证后回滚）
- [x] 文件级循环检测：新增 `scripts/check-file-cycles.mjs`——把相对 specifier（含 `.js`→`.ts` ESM 后缀映射）解析为模块图并提出 intra-package 循环；两处已知循环均在 `KNOWN_CYCLES` 基线内，0 new
- [x] 接入聚合门禁：`package.json` 新增 `check:file-cycles` 并加入 `audit:governance`
- [x] `eslint.config.js` 增加 `workspace-package-boundaries` 块：`packages/*`/`flux-lib/*`/`examples/*` 源禁止 `@nop-chaos/main` / `@demo-extension`（用 core `no-restricted-imports` patterns，未引入新插件）
- [x] 存量无违规：新规则启用后 `pnpm lint`（`--force` 全量）退出码 0
- [x] 验证 `pnpm lint` 能捕获人为越层 import（`__boundary_probe.ts` 探针，已回滚）

Exit Criteria:

- [x] 相对路径形式跨包深导入能被检测（探针输出已记录）
- [x] 文件级循环检测报出两处已知循环：`[check-file-cycles] OK (397 files; 2 known-baseline cycles, 0 new)`
- [x] `pnpm lint` 能捕获人为越层 import（探针输出已记录）
- [x] 新增规则启用后 `pnpm lint` 存量代码退出码 0
- [x] `docs/logs/2026/10-16.md` 已更新

### Phase 4 - 死代码与未使用依赖清理

Status: completed
Targets: 各 `package.json`、`packages/shared/src/auth/index.ts`、`packages/e2e-shared/src/types.ts`、`examples/*`、`eslint.config.js`

- Item Types: `Fix`, `Decision`

- [x] 删除 `apps/main` 12 个未使用运行时依赖（`@fortawesome/fontawesome-free`、`class-variance-authority`、`clsx`、`cmdk`、`embla-carousel-react`、`input-otp`、`react-day-picker`、`react-json-view-lite`、`react-resizable-panels`、`tailwind-merge`、`vaul`、`yaml`）——与 `flux-lib/ui` 重复声明，删除同时消除重复实例风险
- [x] 删除根未使用 devDependencies（26 个）。**决策**：`husky` 保留并补 `prepare: "husky"`（`.husky/pre-commit` 调用 lint-staged，是实际使用的）；`sonner`/`yaml` 经脚本消费，保留
- [x] 修正 `lucide-react` 版本漂移：`apps/main`/`packages/core`/`examples/extension-demo` 从 `^1.7.0` 统一为 `flux-lib/ui` 的 `^1.17.0`
- [x] 删除死文件 `packages/shared/src/auth/index.ts` 与死常量 `DEFAULT_NAV_TIMEOUT`
- [x] 删除一次性脚本 `tests/e2e/tmp-repro-react-306.mjs`（及本地 scratch `scripts/dev-mock-walkthrough.mjs`、`scripts/verify-upstream-fixes.mjs`）
- [x] `examples/extension-demo` 构建改用 `nop-extension-dev` bin（原为 `node ../../packages/extension-dev/src/cli.mjs` 绕过）
- [x] 补 `private: true` 至 `packages/core`、`e2e-shared`、`extension-host`、`vite-plugin-prototype-server`、`delta-merge`
- [x] `delta-merge` 与 `vite-plugin-prototype-server` 的 `exports.types` 从 `./src/index.ts` 改为 `./dist/index.d.ts`
- [x] `packages/shared` 补 `react` peerDependency（`src/types/extension.ts` 引用 `ComponentType`）
- [x] 清理幻影 peer：`extension-host` 移除 `react`/`react-dom` peer（纯 TS 包，src 零 react import）。**决策**：`core` 的 `i18next` peer 保留——i18n 单例门禁要求「导入 react-i18next 必须声明 i18next」，移除会破坏该门禁
- [x] `examples/extension-demo-external` 移除 4 个未使用 SDK 依赖（`@nop-chaos/flux`/`tailwind-preset`/`theme-tokens`/`ui`）与 `@nop-chaos/ui` peer；幽灵 `plugin-bridge` tgz 已在 45 计划清除
- [x] `eslint.config.js` 移除死的 `packages/ui/src/**` glob
- [x] `pnpm install` 后 `pnpm typecheck && pnpm build && pnpm lint && pnpm test` 全绿

Exit Criteria:

- [x] `pnpm audit:knip` 退出码为 0
- [x] `pnpm build` 后 React / react-dom / sonner / zustand 单实例（`check-main-external-runtime-deps` 退出码 0，build 内执行）
- [x] `pnpm typecheck && pnpm build && pnpm lint && pnpm test` 退出码全 0
- [x] 5 个包已标 `private: true`；`delta-merge` / `vite-plugin-prototype-server` 的 `types` 指向 `dist`
- [x] `docs/logs/2026/10-16.md` 已更新

### Phase 5 - Owner Doc 漂移修正

Status: completed
Targets: `README.md`、`README.en.md`、`AGENTS.md`、`docs/design/{overview,styling-system-specification,extension-system,package-exports-spec,backend-integration}.md`、`docs/references/mock-data.md`、`docs/index.md`

- Item Types: `Fix`

- [x] README：修正全部死链（`docs/NN-*.md` → `docs/design/*` / `docs/references/*` / `docs/examples/*` / `docs/index.md`）；删除 `packages/ui/` 空壳树条目并补 `extension-host`/`delta-merge`/`e2e-shared`；端口 5173 → 4173
- [x] README.en.md：同样修正死链 + 删除已移除的 plugin 段（`docs/08-plugin-dev-guide.md`、`docs/05-plugin-system.md`、Plugin Management 表格行、`## Plugin Development` 段），改为 Extension 指向
- [x] `AGENTS.md`：`packages/ui` → `flux-lib/ui`（Scope/Workspace Layout/Formatting/TypeScript 四处）；Workspace Layout 补全遗漏包；theme token 来源改为 `packages/theme-tokens/src/styles.css` + `flux-host-token-extension.css`；Playwright 启动命令对齐；补 Tailwind v4 CSS-first 说明
- [x] `overview.md`：`MenuItem` 片段删除重复 `schemaPath`，补 `badge` / `sort`（`pluginUrl` 已随 45 计划移除，不再补）；pageType 为 4 种；删除「插件清单声明」表述
- [x] `extension-system.md`：文件路径改为 `packages/extension-host/src/*`；`ShellExtension` 片段补 `minHostApiVersion`/`profiles`/`supportedLanguages`/`i18n`/`pageTransformers`；示例构建方式改为 rolldown ESM
- [x] `styling-system-specification.md`：`darkMode` 三处改为 `['selector','[data-mode="dark"]']` 并说明 `.dark` 类已非 Tailwind 触发路径；`.meta_text` → `.eyebrow-text`；Google Fonts 约定改为实际只用 Font Awesome（非阻塞）；相关文档路径改为 `docs/references/style-interaction-guidelines.md`；`tailwindcss` 版本 `^4.3.3`；`tailwind.css` 补第 4 行 `@source`；preset 颜色映射补双轨 fallback 与 danger/info/popover/sidebar 说明；修正 §3.2/§3.3/§3.4 编号顺序
- [x] `package-exports-spec.md`：Strategy A 补 `e2e-shared`/`extension-dev`；Strategy B 补 `delta-merge`/`vite-plugin-prototype-server`，并注明 `@nop-chaos/ui` 源码位于 `flux-lib/ui`；`Last updated` 更新为 2026-10-16
- [x] `backend-integration.md`：删除已移除的 plugin 页面引用
- [x] `mock-data.md`：路径改为 `docs/design/backend-integration.md`
- [x] `docs/index.md`：补 design/testing/bugs/plans/skills 索引；新增 `docs/analysis/` 一节与 `docs/audits/`、`docs/context/` 目录说明
- [x] `docs/logs/index.md`：补 `10-16` / `10-14` / `10-13` / `09-09` 条目。**裁定**：plan 提到的「flux-sync 结构描述错误（扁平 vs `{year}/`）」经核实为**审计误报**——`docs/logs/flux-sync/2026/` 子目录实际存在，结构描述正确，未改动
- [x] `docs/design/*` 复核：无「Proposed vs Current」章节（`rg` 零命中「Proposed Design / Current vs Proposed」）。「演进」一词在 `shell-profiles.md` / `main-bundle-dependency-spec.md` 出现，但均为「不写演进叙事」的否定式表述，非违规
- [x] 全仓死链扫描：脚本化检查 README/README.en/docs 全部相对链接 → `ALL LINKS OK`
- [x] `pnpm format:check` 通过

Exit Criteria:

- [x] README / README.en 中所有文档链接目标文件均存在（脚本化检查通过）
- [x] `docs/index.md` 中所有链接目标存在
- [x] 每个被修正的 owner doc 段落都能在 live repo 中找到对应事实
- [x] `pnpm format:check` 退出码为 0
- [x] `docs/logs/2026/10-16.md` 已更新

## Closure Gates

> **关闭条件**：只有本 section 所有条目以及每个 Phase 的 Exit Criteria 全部勾选为 `[x]` 后，才能将 `Plan Status` 改为 `completed`。

- [x] 五个治理门禁全部为绿且已在 CI 中生效（不再是恒红或未接线）
- [x] `format:check` 在 HEAD 状态下恢复为绿（全仓重新符合 `.prettierrc`，作为独立提交 `6da1e81`）
- [x] `check:duplicates` 的 threshold（1.5）已是可达成基线（当前 0.85%），门禁重新具备信号
- [x] `knip` 覆盖根 scripts/tools、`packages/extension-dev` 的 `.mjs`；`flux-lib/**` 按 vendor 整体 ignore（决策记录于 Phase 1）
- [x] 深层 import 检测能捕获相对路径逃逸；文件级循环检测（`check:file-cycles`）已接入聚合门禁
- [x] `pnpm lint` 通过 `no-restricted-imports` 阻止 package 越层 import（探针验证）
- [x] 未使用依赖已清理（apps/main 12 + 根 26 + examples）；React / react-dom / sonner / zustand 单例仍成立
- [x] 死代码已清理；`private: true` 与 `types` 路径已修正
- [x] owner docs 与 live baseline 一致（AGENTS.md / README / design docs / index；死链扫描 `ALL LINKS OK`）
- [x] 不存在被静默降级到 deferred / follow-up 的 in-scope owner-doc drift 或硬门禁失败项
- [x] 独立子 agent closure-audit 已完成并记录证据
- [x] `pnpm typecheck`
- [x] `pnpm build`
- [x] `pnpm lint`
- [x] `pnpm test`

## Deferred But Adjudicated

### 样式系统整改（`data-slot` 缺失、`cn()` 使用率、硬编码颜色、任意值提取）

- Classification: `out-of-scope improvement`
- Why Not Blocking Closure: 这些是实现风格与设计一致性问题，不构成 live defect 或 contract drift。现有 Tailwind 类名产出正确、主题令牌正确生效，CI 门禁不会因此变红。它们属于独立的设计系统治理工作，应由专门计划收口。
- Successor Required: `yes`
- Successor Path: 新开样式系统治理计划，入口条件是 flux 侧 `flux-guide` 样式规范需要落地到 host

### 代码规范整改（导入分组、`useCallback` 密度、服务文件命名）

- Classification: `out-of-scope improvement`
- Why Not Blocking Closure: AGENTS.md 的这些条目是书写约定，未被任何 lint 规则或 CI 步骤强制，因此不构成硬门禁失败。它们是全仓范围的机械性重写，混入门禁接线计划会显著放大回归面。
- Successor Required: `yes`
- Successor Path: 新开代码规范一致性计划；若要在计划内强制，建议先把导入分组等约定落成 ESLint 规则

### 测试覆盖补齐（登录页、主题切换、dashboard、`packages/ui`）

- Classification: `out-of-scope improvement`
- Why Not Blocking Closure: 当前无 coverage threshold 硬门禁，已有测试全绿。`loadExtensions` 失败路径测试已在 45 计划 Phase 2 覆盖（那是修复缺陷所必需的 verification），其余为零测试区域属覆盖增强。
- Successor Required: `yes`
- Successor Path: 待设定 coverage threshold 后的专项补齐计划

### 诊断脚本清理（`tests/e2e/` 下 6 个调试用 spec）

- Classification: `watch-only residual`
- Why Not Blocking Closure: 这些文件以 `test.skip` 形式存在，不会产生失败或噪音。清理它们是测试目录卫生问题，不影响门禁信号。
- Successor Required: `yes`
- Successor Path: 测试覆盖补齐计划一并处置

### `apps/main/src/services/http.ts` ↔ `authApi.ts` 循环重构

- Classification: `optimization candidate`
- Why Not Blocking Closure: 本计划只补检测能力让该循环可见（已列入 `check-file-cycles` 的 `KNOWN_CYCLES` 基线），不重构它。当前双方均为函数声明提升，运行时安全。重构需要把 token 刷新接缝抽到第三个模块，属独立改动。
- Successor Required: `yes`
- Successor Path: 新开 services 分层收敛计划

### 6 个 500-700 行的 WARN 文件未继续拆分

- Classification: `watch-only residual`
- Why Not Blocking Closure: `check-oversized-code-files` 的 ERROR 阈值是 700 行（0 error 即通过），WARN（>500）不失败。这 6 个文件（`generate-extension.mjs` 605、`debug.ts` 600、`http/client.test.ts` 531、`FluxAdapter.ts` 525、`graphqlArgs.test.ts` 514、`extensions/index.test.ts` 512）已按内聚性拆分过一轮，剩余体量属合理；WARN 仅作提示。
- Successor Required: `no`
- Successor Path: 无

## Non-Blocking Follow-ups

- `apps/main/src/pages/flow-editor/[id]/useFlowEditorState.ts:196-206` 的选中态清理可改为渲染期派生（当前有两处 `eslint-disable react-hooks/set-state-in-effect`）→ 代码规范计划
- `AppShell.tsx:94` 无条件拉菜单与 `AppRoutes.tsx:91` 的 auth 门控不一致（重复请求）→ 独立优化
- `pageRegistry.tsx:45` 的 `contributedBuiltinPageRegistry` 模块级单例无清理机制 → 独立优化
- 双 token 存储 desync 风险（`authStore.ts` 与 `http.ts:87` 的 `clearTokens`）→ 需独立缺陷计划

## Closure

Status Note: Phase 1-5 于 2026-10-16 全部落地。四个恒红门禁（knip / jscpd / i18n-singleton / oversized）已可收敛并接入 CI（新增 `Governance Gates` job + `pnpm audit:governance` 聚合脚本），另新增文件级循环检测门禁。`format:check` 在 HEAD 的 293 文件红状态通过一次隔离的归一化提交（`6da1e81`）恢复为绿。五个 Phase 的 Exit Criteria 与 Closure Gates 已逐条勾选，并由独立子 agent 完成 closure audit（先于标记 completed）。Phase 1 非归一化部分及 Phase 2-5 提交为 `1d4ada4`。

Closure Audit Evidence:

- Auditor / Agent: 独立子 agent closure audit（fresh session，2026-10-16）
- Evidence:
  - 门禁：#1 knip、#2 jscpd、#3 i18n-singleton、#4 oversized、#5 file-cycles 五者退出码均 0；`pnpm audit:governance` 聚合脚本一次跑完
  - CI：`.github/workflows/ci.yml` 新增 `governance` job 运行 `pnpm audit:governance`（非 continue-on-error）
  - `format:check`：退出码 0；归一化提交 `6da1e81`（283 文件 + `.prettierignore` 排除 vendor `flux-lib/`）
  - 分析器：`analyze-main-package-graph.mjs` 相对路径逃逸检测（探针验证）；`scripts/check-file-cycles.mjs`（397 files；2 known-baseline cycles，0 new）
  - ESLint 边界：`workspace-package-boundaries` 块，探针验证可捕获 `@nop-chaos/main` 越层 import；存量 `pnpm lint --force` 0 error
  - 依赖/死代码：apps/main 12 + 根 26 + examples 未使用依赖清除；`shared/src/auth/index.ts`、`DEFAULT_NAV_TIMEOUT`、两个绝对路径 scratch 脚本删除；5 包补 `private: true`；`delta-merge`/`vite-plugin-prototype-server` types → dist
  - 文档：死链扫描 `ALL LINKS OK`；AGENTS.md / README / README.en / overview / styling / extension-system / package-exports-spec / backend-integration / mock-data / docs/index 全部对齐 live baseline
  - 全绿：`pnpm typecheck`（23/23）、`build`（13/13）、`lint`（0 error）、`test`（22/22）

Follow-up:

- 承 45 计划：45 已 completed，无剩余
- 见下方 Non-Blocking Follow-ups 与 Deferred But Adjudicated
