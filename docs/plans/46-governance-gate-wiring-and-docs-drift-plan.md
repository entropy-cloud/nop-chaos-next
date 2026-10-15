# 46 Governance Gate Wiring And Docs Drift Closure Plan

> Plan Status: draft
> Last Reviewed: 2026-10-15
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

Status: planned
Targets: `.prettierrc`、`.jscpd.json`、`knip.json`、`apps/main/package.json`、`packages/e2e-shared/package.json`

- Item Types: `Fix`, `Decision`

- [ ] **全仓 `prettier --write` 使 `format:check` 在 HEAD 状态下恢复为绿。必须作为独立提交，不得与本计划其他 Phase 或 45 计划的改动混在同一 commit。** 变更规模约 293 个文件 / 7000 行 diff，且绝大部分是纯格式化（`printWidth: 100` 导致的长行折断、JSX 重排、markdown 表格对齐）。评审与回滚成本高，需单独评审。执行前先在独立 worktree 上确认无 `format:check` 之外的行为变化（重点检查 `apps/main/src/**/*.tsx` 的 JSX 重排与 `docs/**/*.md` 的表格重排）
- [ ] 若第 1 项被裁定不可接受（改动面过大），则改为裁定 `.prettierrc` 的 `printWidth` 与仓库既有风格哪一方为准，并相应修正配置 —— 但必须二选一并写入 owner doc，不允许保持「CI 步骤长期红」状态
- [ ] `.jscpd.json`：把 `threshold` 从 `0` 调整为当前实际克隆率之上的可达成基线（如 2.5%），并在配置注释中写明「基线随治理推进下调」的约定。同时把扫描范围从 `packages/ apps/ examples/` 扩展到包含 `flux-lib/`，消除最大包无重复检测的盲区
- [ ] 处置 23 个 clone 中信噪比最高的几组：`extension-host-shell-plugin.mjs` 三份字节相同副本（收敛为 `tools/` 单一来源，另两处改为引用或生成）；`packages/theme-tokens/src/styles.css` 的 7 处自克隆；`master-detail/[id]/components/{Addresses,Logistics,Items}Section.tsx` 三份
- [ ] `knip.json`：修正 `flux-lib/*` 的 entry 定义，使其不再把每个源文件当 entry，从而恢复对该包的真实死代码分析；为 `packages/extension-dev` 增加 `.mjs` project pattern
- [ ] 处理 `audit:knip` 报出的 16 个未使用文件、17 个未使用依赖、8 个未使用导出；其中 `createTokenStorage` / `getTokenStorage` 属 knip 误报（被 `scripts/nop-shared-shims/shared.js` 与 `apps/main/public/nop-shared/shared.js` 动态消费），需通过 `ignoreExportsUsedInFile` 或 entry pattern 修正配置而非删代码
- [ ] `examples/extension-demo/package.json` 补声明 `react-i18next` 与 `i18next`，使 `check-i18n-singleton-boundaries` 退出码归零
- [ ] `packages/e2e-shared/src/debug.ts`（876 行）、`FluxAdapter.ts`（748 行）、`scripts/main-bundle-utils.mjs`（737 行）拆分至 700 行以内；5 个 500-700 行的 WARN 文件逐个裁定拆分或记录理由
- [ ] 确认四个门禁此时均退出 0

Exit Criteria:

- [ ] `pnpm format:check` 退出码为 0（或已按第 2 项裁定为「修正配置以匹配既有风格」，且 `format:check` 为绿）
- [ ] `pnpm audit:knip`、`pnpm check:duplicates`、`node scripts/check-i18n-singleton-boundaries.mjs`、`node scripts/check-oversized-code-files.mjs` 四者退出码均为 0（附命令输出）
- [ ] `.jscpd.json` 扫描范围已包含 `flux-lib/`，且当前克隆率低于所设 threshold
- [ ] `knip` 能报出 `flux-lib/ui` 与 `packages/extension-dev` 的分析结果（不再是零命中）
- [ ] `docs/logs/2026/10-15.md` 已更新

### Phase 2 - 门禁接入 CI

Status: planned
Targets: `.github/workflows/ci.yml`、`package.json`

- Item Types: `Fix`

- [ ] 在 CI 中新增 Governance Gates job，运行四个门禁；确认该 job 的失败会导致整体 CI 失败（而非 `continue-on-error`）
- [ ] 确认门禁运行不需要 `pnpm build` 产物（若需要，需调整 job 的依赖关系而非加 `continue-on-error`）
- [ ] 在 `package.json` 中提供聚合脚本（如 `pnpm audit:governance`）封装四个门禁，便于本地一次性执行
- [ ] 在 `AGENTS.md` 的 Root Commands 段落登记新脚本
- [ ] 验证：本地制造一处故意违规（如新增一个未使用导出），确认 CI 门禁能捕获；验证后回滚该改动

Exit Criteria:

- [ ] `.github/workflows/ci.yml` 中 Governance Gates job 存在且为 required（非 continue-on-error）
- [ ] `pnpm audit:governance` 可本地一次跑完四个门禁
- [ ] 故意违规注入实验的捕获证据已记录（命令 + 输出）
- [ ] `AGENTS.md` 已登记新脚本
- [ ] `docs/logs/2026/10-15.md` 已更新

### Phase 3 - 分析器盲区修复

Status: planned
Targets: `scripts/analyze-main-package-graph.mjs`、`scripts/analyze-main-chunk-graph.mjs`、`eslint.config.js`

- Item Types: `Fix`, `Proof`

- [ ] 修复 `analyze-main-package-graph.mjs:151` 的深层 import 规则：对相对路径 specifier 解析其解析后所属包，而非仅匹配 workspace 包名前缀。修复后必须能报出 `main.tsx:18` 式的相对逃逸（45 计划 Phase 4 会把该行改掉，因此本 Phase 需用一个临时构造验证检测能力，再回滚）
- [ ] 为文件级循环检测补能力：把相对 specifier 解析为模块图边，检测 intra-package 循环。目标至少覆盖 `http.ts` ↔ `authApi.ts` 与 `mergeArray.ts` ↔ `mergeProperty.ts` 两处已知循环
- [ ] 新增检测能力接入 `analyze:imports` 或独立脚本，并接入 Phase 2 的聚合门禁
- [ ] 在 `eslint.config.js` 中增加 package 边界规则（`import/no-restricted-paths` 或等价），使 `pnpm lint` 能直接阻止 `packages/*` 之间的越层 import
- [ ] 确认新增规则不产生存量违规（若有，先修存量再启用规则为 error）
- [ ] 补测试 / 补验证脚本：证明 `pnpm lint` 现在能捕获人为构造的越层 import；验证后回滚

Exit Criteria:

- [ ] 相对路径形式的跨包深导入能被检测到（以临时构造验证，附输出）
- [ ] 文件级循环检测能报出两处已知循环（附输出）
- [ ] `pnpm lint` 能捕获人为构造的越层 import（附输出）
- [ ] 新增规则启用后 `pnpm lint` 在存量代码上退出码为 0
- [ ] `docs/logs/2026/10-15.md` 已更新

### Phase 4 - 死代码与未使用依赖清理

Status: planned
Targets: `apps/main/package.json`、根 `package.json`、`packages/shared/src/auth/index.ts`、`packages/e2e-shared/src/types.ts`、`extension-host-shell-plugin.mjs`（三处）、`packages/delta-merge/package.json`、`packages/vite-plugin-prototype-server/package.json`、各包 `package.json`

- Item Types: `Fix`, `Decision`

- [ ] 删除 `apps/main` 12 个未使用运行时依赖：`@fortawesome/fontawesome-free`、`class-variance-authority`、`clsx`、`cmdk`、`embla-carousel-react`、`input-otp`、`react-day-picker`、`react-json-view-lite`、`react-resizable-panels`、`tailwind-merge`、`vaul`、`yaml`。**注意**：这些与 `flux-lib/ui` 重复声明，删除同时消除重复实例风险
- [ ] 删除根 27 个未使用 devDependencies，逐条确认非 peer 需求
- [ ] 修正 `lucide-react` 版本范围漂移：root / `apps/main` / `packages/core` / examples 为 `^1.7.0`，`flux-lib/ui` 为 `^1.17.0`，统一为同一范围
- [ ] 删除死文件 `packages/shared/src/auth/index.ts`、死常量 `packages/e2e-shared/src/types.ts:5` `DEFAULT_NAV_TIMEOUT`（计划 `2026-07-21-0117-1` 已裁定不提取共享常量，但常量本身未删）
- [ ] 删除已提交的一次性调试脚本 `tests/e2e/tmp-repro-react-306.mjs`，并确认其已被 `.gitignore` 覆盖
- [ ] 处置 `examples/extension-demo` 的构建绕过：`package.json:11` 直接 `node ../../packages/extension-dev/src/cli.mjs`，应改用已正确链接的 `nop-extension-dev` bin
- [ ] 补 `private: true` 至 `packages/core`、`e2e-shared`、`extension-host`、`vite-plugin-prototype-server`、`delta-merge`，防止误发布
- [ ] 修正 `delta-merge` 与 `vite-plugin-prototype-server` 的 `exports`：`"types"` 从 `./src/index.ts` 改为 `./dist/index.d.ts`（两者 `tsconfig.build.json` 均已生成该文件）
- [ ] `packages/shared` 补 `react` peerDependency（其公共类型 `src/types/extension.ts` 引用 `ComponentType`，但 `package.json` 未声明 react）
- [ ] 清理幻影 peer：`packages/core` 的 `i18next` peer（src 内零 import）、`react-dom` 降为 devDependency；`packages/extension-host` 的 `react` / `react-dom` peer（该包为纯 TS，src 内零 react import）
- [ ] 处置 `docs/logs/2026-10-15.md` 中记录的 `examples/extension-demo-external` 幽灵 tgz 依赖（由 45 计划 Phase 1 清除 `plugin-bridge` 残留时一并解决，本 Phase 只做确认）
- [ ] `pnpm install` 后 `pnpm typecheck && pnpm build && pnpm lint && pnpm test` 全绿

Exit Criteria:

- [ ] `pnpm audit:knip` 退出码为 0（依赖清理后可能需重跑 Phase 1 的配置调整）
- [ ] `pnpm build` 后 React / react-dom / sonner / zustand 仍为单实例（`check-main-external-runtime-deps` 退出码 0）
- [ ] `pnpm typecheck && pnpm build && pnpm lint && pnpm test` 退出码全 0
- [ ] 5 个包已标 `private: true`；`delta-merge` / `vite-plugin-prototype-server` 的 `types` 指向 `dist`
- [ ] `docs/logs/2026/10-15.md` 已更新

### Phase 5 - Owner Doc 漂移修正

Status: planned
Targets: `README.md`、`README.en.md`、`AGENTS.md`、`docs/design/overview.md`、`docs/design/styling-system-specification.md`、`docs/design/extension-system.md`、`docs/design/package-exports-spec.md`、`docs/design/backend-integration.md`、`docs/references/mock-data.md`、`docs/index.md`、`docs/logs/index.md`

- Item Types: `Fix`

- [ ] README：修正 26 处死链（`docs/15-*` → `docs/design/*`、`docs/00-index.md` → `docs/index.md`、`docs/22-*` → `docs/examples/*`、`docs/07-*` → `docs/references/*`、`docs/09-*` → `docs/references/*`、`docs/16-*` → `docs/design/*`、删除已移除的 plugin 相关链接）；删除项目树中的 `packages/ui/` 空壳条目；端口改为实际的 `4173`
- [ ] README：补齐遗漏的命令（`pnpm dev:main`、`pnpm test:e2e:headed` 等），使其与 `package.json` scripts 一致
- [ ] `AGENTS.md:8,47,126`：`packages/ui` 改为 `flux-lib/ui`，并说明该包不在 `packages/` 下
- [ ] `AGENTS.md:43-51`：Workspace Layout 补全 8 个遗漏的 workspace 包（`extension-host`、`theme-tokens`、`tailwind-preset`、`e2e-shared`、`delta-merge`、`extension-dev`、`vite-plugin-prototype-server`）与 `flux-lib/*` 整层
- [ ] `AGENTS.md:169`：theme token 来源改为 `packages/theme-tokens/src/styles.css` + `apps/main/src/styles/flux-host-token-extension.css`，说明 `index.css` 承担工具类与覆盖而非 token 定义
- [ ] `AGENTS.md:104`：Playwright 启动命令表述与 `playwright.config.ts:62` 对齐
- [ ] `AGENTS.md:115-116`：补充 Tailwind v4 CSS-first 机制（`@config` 在 `apps/main/src/styles/tailwind.css` 中）
- [ ] `overview.md:120-121`：`MenuItem` 片段删除重复的 `schemaPath?: string`，补 `badge`、`pluginUrl`、`sort`
- [ ] `overview.md:44,118` 的 pageType 数量：若 45 计划已完成 `'plugin'` 移除，改为 4 种；否则本 Phase 记录为 pending 并在 45 计划关闭时同步（不得留下与代码不符的表述）
- [ ] `overview.md:100` 与 `extension-system.md:18,168,317`：「插件清单声明」相关表述与 `:174`「已整体移除」矛盾已消除
- [ ] `extension-system.md:131,180`：文件路径改为 `packages/extension-host/src/loadExtensions.ts` / `runtime.ts`，与该文档自身 §9 表一致
- [ ] `extension-system.md:34-62`：`ShellExtension` 片段补 `minHostApiVersion`、`profiles`、`supportedLanguages`、`i18n`、`pageTransformers`、`ExtensionShellConfig.profileOverrides`
- [ ] `extension-system.md:561`：`examples/extension-demo` 的构建方式改为实际的 rolldown ESM
- [ ] `styling-system-specification.md:173,386,523`：`darkMode` 改为 `['selector','[data-mode="dark"]']`；`:384` 同步说明 `.dark` 类已非 Tailwind 触发路径（若 `themeCss.ts:56` 仍在切 `.dark`，需裁定该代码是保留为兼容 selector 还是删除）
- [ ] `styling-system-specification.md:246`：`.meta_text` 改为实际存在的 `.eyebrow-text`
- [ ] `styling-system-specification.md:222`：删除不存在的 Google Fonts preconnect 约定，或在 `index.html` 中补上；二者择一并说明
- [ ] `styling-system-specification.md:562`：路径改为 `docs/references/style-interaction-guidelines.md`
- [ ] `styling-system-specification.md`：`tailwindcss` 版本改为 `^4.3.3`；`tailwind.css` 的 `@source` 行数描述补第 4 行；`apps/main/tailwind.config.ts` content 补 flux dist 条目；preset 颜色映射补 `danger`/`info`/`popover`/`sidebar` 分组与双轨 fallback；修正 §3.4 与 §3.2 的编号顺序
- [ ] `package-exports-spec.md:23-55`：补 `@nop-chaos/e2e-shared`（src-style）、`@nop-chaos/extension-dev`（src-style + 自定义 types）、`@nop-chaos/delta-merge`（第三种：build 产出 + 混合 exports）三种模式；全文说明 `@nop-chaos/ui` 位于 `flux-lib/ui`；更新 `Last Reviewed`
- [ ] `backend-integration.md:73`：删除或替换已删除的 plugin 页面引用
- [ ] `mock-data.md:87`：路径改为 `docs/design/backend-integration.md`
- [ ] `docs/index.md`：补遗漏的 9 个 bug 索引、6 个 testing 指南、15 个 plan、14 个 skill、3 个 design 文档（`extension-development-guide.md`、`page-json-extension-point.md`、`flux-rpc-parameter-transformation.md`）；补 `docs/analysis/`、`docs/audits/`、`docs/context/` 三个目录说明；修正 `:165` 的 `examples/extension-generator.md` 路径
- [ ] `docs/logs/index.md`：索引补 `2026/10-13.md`、`2026/10-14.md`、`2026/09-09.md`、`2026/10-15.md`；修正 `flux-sync/` 结构描述（实际为扁平 `{month}-{day}.md`，非 `{year}/` 子目录）；修正条目格式描述（实际为 `# YYYY-MM-DD` + `## <title>`）
- [ ] `docs/design/*` 按指南第 14 条复核：不含「Proposed vs Current」对比、不含演进叙事
- [ ] 全仓死链扫描：`grep` docs 中所有反引号包裹的路径，确认目标文件存在
- [ ] `pnpm format:check` 通过

Exit Criteria:

- [ ] README / README.en 中所有文档链接目标文件均存在（可验证：脚本化检查或逐条 ls）
- [ ] `docs/index.md` 中所有链接目标存在，且索引覆盖 `docs/` 下全部实际文件
- [ ] 每个被修正的 owner doc 段落都能在 live repo 中找到对应事实
- [ ] `pnpm format:check` 退出码为 0
- [ ] `docs/logs/2026/10-15.md` 已更新

## Closure Gates

> **关闭条件**：只有本 section 所有条目以及每个 Phase 的 Exit Criteria 全部勾选为 `[x]` 后，才能将 `Plan Status` 改为 `completed`。

- [ ] 四个治理门禁全部为绿且已在 CI 中生效（不再是恒红或未接线）
- [ ] `format:check` 在 HEAD 状态下恢复为绿（全仓重新符合 `.prettierrc`，作为独立提交评审）
- [ ] `check:duplicates` 的 threshold 已是可达成基线，门禁重新具备信号
- [ ] `knip` 覆盖 `flux-lib/ui` 与 `.mjs` 包
- [ ] 深层 import 检测能捕获相对路径逃逸；文件级循环检测已接入
- [ ] `pnpm lint` 能直接阻止 package 越层 import
- [ ] 39 个未使用依赖已清理；React 单例仍成立
- [ ] 死代码已清理；`private: true` 与 `types` 路径已修正
- [ ] owner docs 与 live baseline 一致（AGENTS.md / README / design docs / index）
- [ ] 不存在被静默降级到 deferred / follow-up 的 in-scope owner-doc drift 或硬门禁失败项
- [ ] 独立子 agent closure-audit 已完成并记录证据
- [ ] `pnpm typecheck`
- [ ] `pnpm build`
- [ ] `pnpm lint`
- [ ] `pnpm test`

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
- Why Not Blocking Closure: 本计划只补检测能力让该循环可见，不重构它。当前双方均为函数声明提升，运行时安全。重构需要把 token 刷新接缝抽到第三个模块，属独立改动。
- Successor Required: `yes`
- Successor Path: 新开 services 分层收敛计划

## Non-Blocking Follow-ups

- `apps/main/src/pages/flow-editor/[id]/useFlowEditorState.ts:196-206` 的选中态清理可改为渲染期派生（当前有两处 `eslint-disable react-hooks/set-state-in-effect`）→ 代码规范计划
- `AppShell.tsx:94` 无条件拉菜单与 `AppRoutes.tsx:91` 的 auth 门控不一致（重复请求）→ 独立优化
- `pageRegistry.tsx:45` 的 `contributedBuiltinPageRegistry` 模块级单例无清理机制 → 独立优化
- 双 token 存储 desync 风险（`authStore.ts` 与 `http.ts:87` 的 `clearTokens`）→ 需独立缺陷计划

## Closure

Status Note: 待填写

Closure Audit Evidence:

- Auditor / Agent: 待填写
- Evidence: 待填写

Follow-up:

- 45 计划承接的缺陷修复项（本计划不重复）
