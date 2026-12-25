# AGENTS.md

## Scope

- Apply these rules to the entire repository.
- This repo is a PNPM workspace monorepo.
- Primary host app: `apps/main`.
- Shared packages: `packages/shared`, `packages/core`, `flux-lib/ui` (the `@nop-chaos/ui` package; `packages/ui/` is a README-only pointer).
- 工作流采用 Attractor-Guided Engineering：roadmap → plan → 独立执行 → 独立审计 → 一计划一提交（见 `docs/age-guides/roadmap-goal-execution.md`）。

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

| Path                                                                                                     | Owns                                                                                           |
| -------------------------------------------------------------------------------------------------------- | ---------------------------------------------------------------------------------------------- |
| `docs/index.md`                                                                                          | authoritative docs navigation baseline                                                         |
| `docs/age-guides/`                                                                                       | all how-to guides（方法论规范文档，现行时态）                                                  |
| `docs/source-of-truth-and-precedence.md` · `docs/design/`                                                | authority rules · stable target state and extension design                                     |
| `docs/skills/` · `.agents/skills/`                                                                       | prompt accumulation · operational skills (nop-git, nop-grillme)                                |
| `docs/testing/`                                                                                          | E2E developer guide · cross-project E2E debugging · testing notes                              |
| `docs/references/` · `docs/examples/`                                                                    | build/flux-sync/style guides · copyable skeletons                                              |
| `docs/roadmaps/` · `docs/plans/<roadmap-slug>/` · `docs/backlog/`                                        | milestones + work-item checkboxes · execution plans isolated per roadmap · e2e-upgrade roadmap |
| `docs/bugs/` · `docs/audits/` · `docs/analysis/` · `docs/context/` · `docs/input/` · `docs/logs/{year}/` | regressions · audits · tradeoffs · context · raw input · append-only dev log                   |
| `../nop-chaos-flux/flux-guide/`                                                                          | external flux authority                                                                        |

## Task Routing

Classify the task before acting; then read the matching guide/owner doc first.

| You are about to...                                          | Read first                                                                                                                                                                                      |
| ------------------------------------------------------------ | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| place or name any document                                   | `docs/age-guides/doc-organization.md`                                                                                                                                                           |
| record or triage an unresolved issue                         | `docs/age-guides/issue-writing.md`                                                                                                                                                              |
| plan or choose the next work                                 | `docs/age-guides/roadmap-authoring.md` + `docs/backlog/e2e-upgrade-roadmap.md`                                                                                                                  |
| write/execute/review/close a plan                            | `docs/age-guides/plan-authoring-and-execution.md`                                                                                                                                               |
| deliver an accepted plan / coordinate roadmap-goal execution | `docs/age-guides/roadmap-goal-execution.md`                                                                                                                                                     |
| run roadmap execution in explicit fast/parallel mode         | `docs/age-guides/parallel-roadmap-execution.md` + `docs/age-guides/roadmap-goal-execution.md`                                                                                                   |
| run any audit or review                                      | `docs/age-guides/audit-execution.md` + `docs/skills/README.md`                                                                                                                                  |
| clarify a fuzzy requirement                                  | `.agents/skills/nop-grillme/SKILL.md`                                                                                                                                                           |
| commit, rebase, search history                               | `.agents/skills/nop-git/SKILL.md`                                                                                                                                                               |
| fix a non-obvious bug                                        | `docs/age-guides/bug-fix-note.md` · `docs/bugs/00-bug-fix-note-writing-guide.md`                                                                                                                |
| cross-project E2E debugging                                  | `docs/testing/02-cross-project-e2e-debugging.md` · `../nop-entropy/docs-for-ai/00-required-reading-e2e-testing.md` · `../nop-entropy/docs-for-ai/02-core-guides/e2e-testing-troubleshooting.md` |
| develop or debug an extension                                | `docs/design/extension-development-guide.md` · `docs/design/extension-system.md` · `packages/extension-dev/README.md`                                                                           |
| work with Flux components                                    | `../nop-chaos-flux/flux-guide/README.md`                                                                                                                                                        |
| build or set up                                              | `docs/references/build-guide.md`                                                                                                                                                                |
| write a dated record: log · testing · discussion             | `docs/age-guides/log-writing.md` · `docs/age-guides/testing-note.md` · `docs/age-guides/discussion-writing.md`                                                                                  |
| check which docs to update after a change                    | `docs/age-guides/doc-maintenance-checklist.md`                                                                                                                                                  |
| understand doc ownership                                     | `docs/source-of-truth-and-precedence.md`                                                                                                                                                        |
| find a how-to guide                                          | `docs/age-guides/README.md`                                                                                                                                                                     |

## Hard Rules

1. **File-in, file-out.** Important inputs and outputs live in files, never only in chat.
2. **Route before code.** Ambiguity first becomes a requirement/discussion file.
3. **Plan when the triggers apply**（契约/数据/集成面、多模块、多会话、>5 文件、~200+ 行、分阶段风险）。
4. **Independence.** Plan 独立评审、独立子代理执行、不同 auditor closure audit；`node tools/plan-status.mjs --check <plan>` 校验收据配对。
5. **Normative docs stay current-tense.** 历史只进 `docs/logs/`。
6. **One fact, one surface.** Work-item status 只在 roadmap checkbox；plan status 只在 plan frontmatter。
7. **Log after significant changes**（`docs/logs/{year}/{month}-{day}.md`）。
8. **Verification is real.** 未实际运行不得报告绿色；局部通过必须标注 scoped。
9. **Lessons promote**: repeated error → lesson → prompt → check script.
10. **Archive is a human decision.**
11. **One accepted plan, one commit.** 交付遵循 `docs/age-guides/roadmap-goal-execution.md`（快照 → fixed-point → `AGE-Plan:` trailer）。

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

When creating, revising, executing, or auditing a file under `docs/plans/`, you MUST read `docs/age-guides/plan-authoring-and-execution.md` first. Plans are execution docs with explicit status, scope, exit criteria, and validation checklists. Re-audit the live repo before claiming completion.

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
