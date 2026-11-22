# AGENTS.md

## Scope

- Apply these rules to the entire repository.
- This repo is a PNPM workspace monorepo.
- Primary host app: `apps/main`.
- Shared packages: `packages/shared`, `packages/core`, `flux-lib/ui` (the `@nop-chaos/ui` package; `packages/ui/` is a README-only pointer).
- Mission driver available at `tools/mission-driver.sh` — see `missions/` for active mission configs.

### Mission Driver

本项目使用 Mission Driver 进行跨计划工作编排。Mission Driver 引擎位于 `../attractor-guided-engineering-template/tools/mission-driver/`（AGE 模板兄弟目录），通过 `tools/mission-driver.sh` 启动。

当前活跃 mission：

- `e2e-upgrade` — 跨项目 E2E 测试基础设施统一升级（详见 `missions/e2e-upgrade.json`、`docs/backlog/e2e-upgrade-roadmap.md`）

Mission Driver 工作流：

1. **CHECK** — 健康检查 (`pnpm typecheck && pnpm build`)
2. **REVIEW_PLANS** — 审阅 `Status: draft` 的计划并提升为 `active`
3. **EXEC_PLANS** — 执行所有 `active` 计划
4. **DRAFT_PLANS** — 读取 roadmap，选择下一个工作项，起草计划
5. **DEEP_AUDIT** — 空闲时自动发起深度审计

每个计划遵循 `docs/plans/00-plan-authoring-and-execution-guide.md` 规范，执行后必须更新 daily log 并经过 closure audit。

### Extension Project Boundary

`extension` 是独立项目，仅在当前仓库中进行联调。修改 extension 代码时，必须遵守以下规则：

- Extension 项目的 `docs/`、`logs/`、`bugs/`、`plans/`、`design/` 等文档和日志必须记录在 extension 自己的项目中，不得记录在当前主项目（nop-chaos-next）的 `docs/` 下。
- 仅当变更同时涉及主项目代码（如 bridge 类型、host 集成逻辑）时，才在当前主项目的 `docs/` 中记录主项目侧的变更。
- 当前主项目的 `docs/bugs/`、`docs/plans/`、`docs/design/` 等指南文件中的流程和格式要求适用于主项目自身，不适用于 extension 项目。

### Sibling Project: nop-chaos-flux

`nop-chaos-flux`（flux 编辑器/渲染器项目）是与本项目同级的兄弟项目。`flux-guide/` 是其面向 AI 的精简开发指南，是查 flux 组件字段、schema、表达式、事件、设计模式时的权威来源。路径以 `../nop-chaos-flux/`（兄弟目录）为基准，仅引用 `flux-guide/`；flux 的其余目录（`docs/`、`AGENTS.md` 等）是其内部开发文档，不属于本项目需要参考的范围。

**何时阅读：** 在实现任何涉及 flux 组件字段、flux schema、flux 事件机制、flux 渲染器集成、或 host 与 flux 之间 bridge 协同的功能之前，先查 `../nop-chaos-flux/flux-guide/`。

## Workspace Layout

- `apps/main`: host React shell, routes, stores, pages, theme, i18n.
- `packages/shared`: shared types and pure utilities.
- `packages/core`: shell components, permission helpers, SystemJS utilities.
- `packages/extension-host`: extension loading, runtime config merge, page transformers.
- `packages/theme-tokens`: CSS custom-property design tokens.
- `packages/tailwind-preset`: shared Tailwind preset + host extension factory.
- `packages/delta-merge`: Nop Delta merge semantics.
- `packages/e2e-shared`: cross-project Playwright EngineAdapter / PageObject / API clients.
- `packages/extension-dev`: zero-source extension dev tooling (`nop-extension-dev` CLI).
- `packages/vite-plugin-prototype-server`: Vite plugin for prototype mode.
- `flux-lib/ui`: the `@nop-chaos/ui` package (reusable UI components, styles, `cn()` helper); `packages/ui/` is a README-only pointer.
- `tests/e2e`: Playwright tests.
- `docs`: project documentation.
- `extensions/`（仓库根）: 本地联调外部业务 extension 的预留目录。其中的子目录是独立项目，不纳入本仓库版本控制（见 `.gitignore` 的 `/extensions/*` 规则，仅保留 `.gitkeep`）。注意区分：宿主源码目录 `apps/main/src/extensions/` 是版本化代码，**不得**被 gitignore 覆盖；同仓管理的示例 extension 放在 `examples/`（用 `pnpm generate:extension` 生成）。

## Package Manager

- Use `pnpm` only.
- Root package manager: `pnpm@10.0.0`.
- Workspace file: `pnpm-workspace.yaml`.

## Root Commands

- `pnpm install`
- `pnpm dev`
- `pnpm dev:main`
- `pnpm build`
- `pnpm typecheck`
- `pnpm lint`
- `pnpm test`
- `pnpm test:e2e`
- `pnpm test:e2e:headed`
- `pnpm audit:governance`（门禁聚合：knip 死代码/依赖 + jscpd 重复率 + i18n 单例边界 + 超大文件；CI `Governance Gates` job 执行同一脚本）

## Package Commands

- `pnpm --filter @nop-chaos/main dev|build|preview|typecheck|lint|test`
- `pnpm --filter @nop-chaos/core build|typecheck|lint|test`
- `pnpm --filter @nop-chaos/shared build|typecheck|lint|test`
- `pnpm --filter @nop-chaos/ui build|typecheck|lint|test`

## Single-Test Commands

### Vitest: one file

- `pnpm --filter @nop-chaos/main exec vitest run src/pages/ai-workbench/index.test.ts`
- `pnpm --filter @nop-chaos/main exec vitest run src/pages/flow-editor/[id]/index.test.ts`

### Vitest: one test name

- `pnpm --filter @nop-chaos/main exec vitest run -t "parses unordered lists, ordered lists, and code blocks"`

### Playwright: one spec

- `pnpm test:e2e -- tests/e2e/login.spec.ts`
- `pnpm test:e2e -- tests/e2e/flow-editor.spec.ts`

### Playwright: one test name

- `pnpm test:e2e -- --grep "can start from login and enter dashboard"`
- `pnpm test:e2e -- --grep "flow editor supports grouped palette, canvas editing, and minimap"`

## Test Runtime Notes

- Playwright config is in `playwright.config.ts`.
- `testDir` is `tests/e2e`.
- Base URL is `http://127.0.0.1:4175`.
- Playwright starts its own preview server: `vite build --mode mock` then `vite preview --mode mock` for `@nop-chaos/main`.
- Unit tests are mostly colocated as `*.test.ts`.
- E2E tests use `*.spec.ts`.

## Tooling

- Turborepo: `turbo.json`（构建缓存与依赖拓扑编排）。
- ESLint flat config: `eslint.config.js`。
- Prettier config: `.prettierrc`。
- EditorConfig: `.editorconfig`。
- TypeScript base config: `tsconfig.base.json`。
- Tailwind base config: `tailwind.config.ts`（Tailwind v4 CSS-first：入口为 `apps/main/src/styles/tailwind.css`，其中 `@config '../../tailwind.config.ts'`）。
- App scanning config: `apps/main/tailwind.config.ts`。
- Dead code detection: `knip.json`。
- Duplicate code detection: `.jscpd.json`。
- Vitest workspace: `vitest.workspace.ts` + `vitest.shared.ts`。

## Formatting

- Prettier handles formatting automatically via `.prettierrc` and pre-commit hook.
- Config: 2-space indentation, single quotes, trailing commas, print width 100, semicolons, LF line endings.
- Keep JSX compact and readable.
- Preserve generator-style formatting in `flux-lib/ui` unless the touched code truly needs changes.

## Imports

- Prefer this grouping order: React, third-party, workspace packages, then relative imports.
- Use `import type` for type-only imports.
- Use workspace aliases only for packages declared in `tsconfig.base.json`.
- Use relative imports for app-local files; current app code does not use an `@/` alias.

## TypeScript

- Keep reusable pure logic in `packages/shared`.
- Keep React-specific reusable logic in `packages/core` or `flux-lib/ui` (the `@nop-chaos/ui` package).
- Export package API types from package entry points when they are part of the public surface.

## Naming

- Zustand stores: `useXStore`.
- Page entry files usually use `index.tsx`.
- Dynamic route folders use bracket notation such as `[id]`.
- Unit tests use `*.test.ts`.
- E2E tests use `*.spec.ts`.

## React Patterns

- React 19 + React Compiler are the workspace baseline.
- Prefer route-level lazy loading for larger pages.
- Do **not** add `useCallback` or `useMemo` by default.
- Prefer render-time derivation over `useEffect` + `setState` mirrors. Use `useEffect` only for external synchronization.
- `useEffectEvent`, `startTransition`, and `useDeferredValue` are not mandatory syntax migrations; use them only when they solve a concrete problem.
- Keep app-global state in Zustand stores under `apps/main/src/store`.
- Keep async server-state in React Query for ordinary React pages.
- Prefer narrow hooks over spreading raw store usage everywhere.

## Routing, Permissions, Extensions

- Current menu model supports `pageType: 'builtin' | 'flux' | 'iframe' | 'external'`.
- Builtin pages resolve through `apps/main/src/router/pageRegistry.tsx`.
- Permission checks happen both in menu filtering and route rendering; preserve both layers.

## Styling

- Tailwind is the main styling approach.
- Theme tokens come from CSS custom properties in `packages/theme-tokens/src/styles.css`（基础 token）与 `apps/main/src/styles/flux-host-token-extension.css`（host 扩展），由 Tailwind config 消费；`apps/main/src/styles/index.css` 承担工具类与覆盖，不定义 token。
- Reuse primitives from `@nop-chaos/ui` before adding local one-off components.
- Use `cn()` for class composition.
- Preserve the repo's glass/theme-driven visual language instead of flattening it into generic defaults.

## Documentation Map

| Path | Owns |
| --- | --- |
| `docs/index.md` | authoritative docs navigation baseline |
| `docs/source-of-truth-and-precedence.md` · `docs/design/` | authority rules · stable target state and extension design |
| `docs/skills/` · `.opencode/skills/` | prompt accumulation · operational skills |
| `docs/testing/` | E2E developer guide · cross-project E2E debugging · testing notes |
| `docs/references/` · `docs/examples/` | build/flux-sync/style guides · copyable skeletons |
| `docs/plans/` · `docs/backlog/` | execution plans · e2e-upgrade roadmap |
| `docs/bugs/` · `docs/audits/` · `docs/analysis/` · `docs/context/` · `docs/input/` · `docs/logs/{year}/` | regressions · audits · tradeoffs · context · raw input · append-only dev log |
| `missions/` · `../nop-chaos-flux/flux-guide/` | local mission configs · external flux authority |
| `docs/guides/` | how-to link hub (no prompt/content moves) |

## Task Routing

Classify the task before acting; then read the matching guide/owner doc first.

| You are about to... | Read first |
| --- | --- |
| start or review non-trivial execution | `docs/plans/00-plan-authoring-and-execution-guide.md` · `docs/guides/roadmap-goal-execution.md` · active plan · latest `docs/logs/` entry |
| cross-project E2E debugging | `docs/testing/02-cross-project-e2e-debugging.md` · `../nop-entropy/docs-for-ai/00-required-reading-e2e-testing.md` · `../nop-entropy/docs-for-ai/02-core-guides/e2e-testing-troubleshooting.md` |
| develop or debug an extension | `docs/design/extension-development-guide.md` · `docs/design/extension-system.md` · `packages/extension-dev/README.md` |
| understand the mission workflow | `docs/backlog/e2e-upgrade-roadmap.md` · `missions/e2e-upgrade.json` |
| work with Flux components | `../nop-chaos-flux/flux-guide/README.md` |
| fix a non-trivial bug | `docs/bugs/00-bug-fix-note-writing-guide.md` |
| build or set up | `docs/references/build-guide.md` |
| understand doc ownership | `docs/source-of-truth-and-precedence.md` |
| find a how-to guide | `docs/guides/README.md` |

## Docs Maintenance

**Docs live in `docs/`** and are the primary source of project knowledge. Always consult `docs/index.md` first for navigation. See `docs/logs/index.md` for log writing conventions and `docs/index.md` for directory roles.

### Cross-Project E2E Debugging Rule

**调试下游项目（nop-entropy-e2e、nop-app-erp）的 E2E 测试之前，必须先读：**

1. 本仓库 `docs/testing/02-cross-project-e2e-debugging.md`（跨项目链路：端口/proxy/前端模式）
2. 下游项目自己的 AI 必读文档（**不可用本仓库文档替代**）：
   - **nop-entropy**：`../nop-entropy/docs-for-ai/00-required-reading-e2e-testing.md`（E2E 必读索引，agent 必须逐个打开通读）+ `../nop-entropy/docs-for-ai/02-core-guides/e2e-testing-troubleshooting.md`（排障指南：Nop RPC 错误处理总是 HTTP 200、SiteMapApi `children:null` 崩溃、`waitForMenuLoaded` 引擎选择器、`render-mode` 匹配、`page.content()` 不猜先看 DOM 等关键陷阱）

核心规则：测试必须访问 nop-chaos-next 前端（4173）通过 Vite proxy 转发到后端（8080），**绝对不能直接访问后端端口**。错误的端口配置会导致测试假阳性失败。

### Mandatory Updates

After completing any significant **CODE CHANGE**, you MUST:

1. **Update the daily dev log** at `docs/logs/{year}/{month}-{day}.md` (reverse chronological, see `docs/logs/index.md` for format).
2. **Update relevant design docs** when changing:
   - Package boundaries or ownership → `docs/design/`
   - Routing, permissions, or shell behavior → relevant doc under `docs/design/`
   - E2E infrastructure or cross-project testing → `docs/testing/`

### Plan Authoring And Execution

When creating, revising, executing, or auditing a file under `docs/plans/`, you MUST read `docs/plans/00-plan-authoring-and-execution-guide.md` first. Plans are execution docs with explicit status, scope, exit criteria, and validation checklists. Re-audit the live repo before claiming completion.

---

## Testing Expectations

- Consider Playwright when changing visible cross-component flows.
- For routing, permissions, theme, or shell changes, run the narrowest meaningful test first.
- Whenever unit tests and e2e tests both pass completely (full green), record that result in the daily dev log and include the verification status explicitly in the git commit message.

## Agent Habits

- Check whether new logic belongs in `shared`, `core`, `ui`, or an app before adding files.

## Bug Fix Test Coverage Rule

After fixing any non-trivial bug, you MUST:

1. **Evaluate whether regression tests are needed.** If the bug had a non-obvious root cause, could be reintroduced by refactoring, or crossed package boundaries, add a test.
2. **Add tests that verify the correct result**, not just the absence of an error.
3. **Prefer adding new regression tests instead of rewriting or weakening existing ones.** Preserve prior coverage whenever possible.
4. **Record complex bugs** in `docs/bugs/` following `docs/bugs/00-bug-fix-note-writing-guide.md`.
5. **Re-run the full test suite** after adding new tests to confirm nothing is broken.
