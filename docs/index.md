# nop-chaos-next Documentation

> Primary docs router. Start here before changing workflow, design, implementation, or documentation.

## Purpose

This `docs/` tree is the durable memory and routing surface for `nop-chaos-next`.

- start here before making workflow, design, implementation, or documentation changes
- prefer the smallest file that answers the current question
- keep durable conclusions in files, not only in chat

## Routing Authority

- `docs/index.md` owns top-level navigation and directory responsibilities
- `AGENTS.md` owns execution workflow and mandatory repository rules
- `docs/source-of-truth-and-precedence.md` defines which artifact answers which question
- `docs/design/` owns the current stable target state and active specs

## Read This First

| If you need to...                                 | Read this first                                   | Then read                                                                    |
| ------------------------------------------------- | ------------------------------------------------- | ---------------------------------------------------------------------------- |
| Understand document ownership and precedence      | `docs/source-of-truth-and-precedence.md`          | the relevant owner doc                                                       |
| Understand the current stable project baseline    | `docs/design/index.md`                            | the relevant file in `docs/design/`                                          |
| Analyze dependency or bundle issues               | `docs/skills/README.md`                           | `docs/skills/main-bundle-dependency-governance.md`, then the related scripts |
| Start or review non-trivial execution             | `docs/age-guides/plan-authoring-and-execution.md` | the active plan and latest log entry                                         |
| Deliver an accepted plan                          | `docs/age-guides/roadmap-goal-execution.md`       | roadmap + `tools/commit-plan.mjs`                                            |
| Run that loop in explicit fast/parallel mode      | `docs/age-guides/parallel-roadmap-execution.md`   |
| Review recent implementation history              | `docs/logs/index.md`                              | the latest dated log file                                                    |
| Develop or debug an extension without host source | `docs/design/extension-development-guide.md`      | `docs/design/extension-system.md`, `packages/extension-dev/README.md`        |
| Look up a past subtle regression                  | `docs/bugs/00-bug-fix-note-writing-guide.md`      | the relevant file in `docs/bugs/`                                            |
| Check build and setup workflow                    | `docs/references/build-guide.md`                  | the relevant design/spec file                                                |
| Record or review testing notes                    | `docs/testing/index.md`                           | the relevant dated testing note                                              |

| Find or list how-to guides | `docs/age-guides/README.md` | canonical guide files stay in their owning directories |

## Directory Roles

- `docs/design/` - current stable target state, active specs, and chosen technical directions
- `docs/skills/` - reusable methods, prompts, and how to use existing tools
- `docs/references/` - stable lookup material and operator guides
- `docs/plans/` - execution plans with closure criteria
- `docs/logs/` - dated implementation memory
- `docs/bugs/` - non-obvious regression and root-cause history
- `docs/issues/` - unresolved-issue intake, one `ISS-NNNN-<slug>.md` per problem (`docs/age-guides/issue-writing.md`; on demand)
- `docs/registries/` - manually maintained machine-readable authoritative registries with schema + validator (on demand)
- `docs/generated/` - derived read-only indexes/reports, regenerable, never hand-edited (on demand)
- `docs/testing/` - manual/exploratory testing notes and guides
- `docs/examples/` - how-to and example docs
- `docs/input/` - raw external input material
- `docs/analysis/` - audit and investigation reports (dated)
- `docs/audits/` - standalone audit outputs
- `docs/context/` - background context material
- `docs/backlog/` - roadmap files (work item queues)
- `docs/roadmaps/` · `docs/plans/<roadmap-slug>/` - roadmap milestones · execution plans per roadmap

## Design (`design/`)

Feature and page design documents. See [`design/index.md`](./design/index.md) for directory purpose and authoring rules.

| Document                                                                              | Description                                            |
| ------------------------------------------------------------------------------------- | ------------------------------------------------------ |
| [overview.md](./design/overview.md)                                                   | 系统架构总览 — 通用壳顶层设计                          |
| [shell-profiles.md](./design/shell-profiles.md)                                       | 多客户端形态 profile（web/mobile）                     |
| [dashboard.md](./design/dashboard.md)                                                 | Dashboard page design                                  |
| [ai-workbench.md](./design/ai-workbench.md)                                           | AI workbench design                                    |
| [flow-editor.md](./design/flow-editor.md)                                             | Flow editor design                                     |
| [master-detail.md](./design/master-detail.md)                                         | Master-detail CRUD design                              |
| [layout-settings.md](./design/layout-settings.md)                                     | Layout settings design                                 |
| [extension-system.md](./design/extension-system.md)                                   | Extension system                                       |
| [extension-development-guide.md](./design/extension-development-guide.md)             | Extension development guide                            |
| [page-json-extension-point.md](./design/page-json-extension-point.md)                 | Page JSON extension point (page transformers)          |
| [flux-rpc-parameter-transformation.md](./design/flux-rpc-parameter-transformation.md) | Flux RPC parameter transformation                      |
| [backend-integration.md](./design/backend-integration.md)                             | Backend integration guide                              |
| [icon-system.md](./design/icon-system.md)                                             | Icon system design                                     |
| [submit-concurrency-guard.md](./design/submit-concurrency-guard.md)                   | Submit concurrency guard spec                          |
| [index.md](./design/index.md)                                                         | Design docs purpose and rules                          |
| [main-bundle-dependency-spec.md](./design/main-bundle-dependency-spec.md)             | Main app dependency spec                               |
| [package-exports-spec.md](./design/package-exports-spec.md)                           | Package exports spec                                   |
| [styling-system-specification.md](./design/styling-system-specification.md)           | Styling system specification                           |
| [e2e-frontend-mode.md](./design/e2e-frontend-mode.md)                                 | E2E 测试前端模式：Vite dev vs nop-web-site JAR         |
| [e2e-shared-infrastructure.md](./design/e2e-shared-infrastructure.md)                 | E2E 测试共享基础设施：PageObject、引擎适配器、代码分发 |

## References (`references/`)

Reference manuals, glossaries, and lookup material.

| Document                                                                        | Description                   |
| ------------------------------------------------------------------------------- | ----------------------------- |
| [build-guide.md](./references/build-guide.md)                                   | Full build and setup guide    |
| [flux-sync-spec.md](./references/flux-sync-spec.md)                             | Flux sync contract and policy |
| [mock-data.md](./references/mock-data.md)                                       | Mock data description         |
| [style-interaction-guidelines.md](./references/style-interaction-guidelines.md) | Style and interaction rules   |
| [icon-naming-and-rendering.md](./references/icon-naming-and-rendering.md)       | Icon system                   |
| [extension-ui-patterns.md](./references/extension-ui-patterns.md)               | Extension UI patterns         |

## Skills (`skills/`)

Reusable analysis and execution methods.

| Document                                                                                                                | Description                        |
| ----------------------------------------------------------------------------------------------------------------------- | ---------------------------------- |
| [README.md](./skills/README.md)                                                                                         | Skills purpose and index           |
| [ai-tone-and-filler-review.md](./skills/ai-tone-and-filler-review.md)                                                   | AI tone and filler review          |
| [branch-merge.md](./skills/branch-merge.md)                                                                             | Branch merge workflow              |
| [code-quality-audit-prompt.md](./skills/code-quality-audit-prompt.md)                                                   | Code quality audit prompt          |
| [code-refactor-prompt.md](./skills/code-refactor-prompt.md)                                                             | Code refactor prompt               |
| [code-refactor-discovery-prompt.md](./skills/code-refactor-discovery-prompt.md)                                         | Code refactor discovery prompt     |
| [deep-audit-execution-framework.md](./skills/deep-audit-execution-framework.md)                                         | Deep audit execution framework     |
| [deprecated-feature-cleanup.md](./skills/deprecated-feature-cleanup.md)                                                 | Deprecated feature cleanup         |
| [doc-evaluation.md](./skills/doc-evaluation.md)                                                                         | Doc evaluation                     |
| [index-routing-audit-prompt.md](./skills/index-routing-audit-prompt.md)                                                 | Docs routing audit prompt          |
| [main-bundle-dependency-governance.md](./skills/main-bundle-dependency-governance.md)                                   | Generic bundle dependency analysis |
| [multi-dimensional-audit-prompt.md](./skills/multi-dimensional-audit-prompt.md)                                         | Multi-dimensional audit prompt     |
| [next-gen-lowcode-attractor-discovery-prompt.md](./skills/next-gen-lowcode-attractor-discovery-prompt.md)               | Next-gen lowcode discovery prompt  |
| [open-ended-adversarial-review-prompt.md](./skills/open-ended-adversarial-review-prompt.md)                             | Open-ended adversarial review      |
| [open-ended-audit-prompt.md](./skills/open-ended-audit-prompt.md)                                                       | Open-ended audit prompt            |
| [react19-best-practices-review.md](./skills/react19-best-practices-review.md)                                           | React 19 best practices review     |
| [unit-test-logic-and-contract-coverage-audit-prompt.md](./skills/unit-test-logic-and-contract-coverage-audit-prompt.md) | Unit-test coverage audit prompt    |

## Examples (`examples/`)

Usage examples and how-to guides.

| Document                                                    | Description         |
| ----------------------------------------------------------- | ------------------- |
| [extension-generator.md](./examples/extension-generator.md) | Extension generator |

## Bugs (`bugs/`)

Bug fix records for non-trivial issues.

| Document                                                                                                              | Description                                        |
| --------------------------------------------------------------------------------------------------------------------- | -------------------------------------------------- |
| [00-bug-fix-note-writing-guide.md](./bugs/00-bug-fix-note-writing-guide.md)                                           | Bug fix note writing guide                         |
| [26-flux-tarball-runtime-require-mismatch.md](./bugs/26-flux-tarball-runtime-require-mismatch.md)                     | Flux tarball runtime require mismatch              |
| [27-main-i18n-initialization-menu-title-fallback.md](./bugs/27-main-i18n-initialization-menu-title-fallback.md)       | Main i18n initialization menu title fallback       |
| [28-core-i18next-singleton-split.md](./bugs/28-core-i18next-singleton-split.md)                                       | Core i18next singleton split                       |
| [29-flux-react-i18next-default-instance-pollution.md](./bugs/29-flux-react-i18next-default-instance-pollution.md)     | Flux react-i18next default instance pollution      |
| [31-e2e-mock-menu-config-missing-dynamic-route.md](./bugs/31-e2e-mock-menu-config-missing-dynamic-route.md)           | E2E mock menu config missing dynamic route         |
| [33-dialog-padding-and-drawer-select-broken.md](./bugs/33-dialog-padding-and-drawer-select-broken.md)                 | Dialog padding and drawer select broken            |
| [34-master-detail-query-sync-effect-loop.md](./bugs/34-master-detail-query-sync-effect-loop.md)                       | Master detail query sync effect loop               |
| [35-auth-managed-token-sync-and-shared-refresh-lock.md](./bugs/35-auth-managed-token-sync-and-shared-refresh-lock.md) | Auth managed token sync and shared refresh lock    |
| [36-extension-contract-half-connection-closure.md](./bugs/36-extension-contract-half-connection-closure.md)           | Extension contract half-connection closure         |
| [37-runtime-state-canonicalization-fixes.md](./bugs/37-runtime-state-canonicalization-fixes.md)                       | Runtime state canonicalization fixes               |
| [38-ai-workbench-lifecycle-cancellation.md](./bugs/38-ai-workbench-lifecycle-cancellation.md)                         | AI Workbench lifecycle cancellation                |
| [39-master-detail-detail-form-button-submit-loop.md](./bugs/39-master-detail-detail-form-button-submit-loop.md)       | Master detail detail confirm loop and empty dialog |
| [44-typescript-esm-node-js-extension-requirement.md](./bugs/44-typescript-esm-node-js-extension-requirement.md)       | TypeScript ESM node .js extension requirement      |
| [45-menu-mapper-null-silently-kills-validation.md](./bugs/45-menu-mapper-null-silently-kills-validation.md)           | menuMapper null silently kills validation          |
| [48-flux-crud-loadaction-signal-abort.md](./bugs/48-flux-crud-loadaction-signal-abort.md)                             | Flux CRUD loadAction signal abort                  |
| [49-flux-dict-loading-selection.md](./bugs/49-flux-dict-loading-selection.md)                                         | Flux dict loading selection                        |
| [50-flux-form-submit-data-empty.md](./bugs/50-flux-form-submit-data-empty.md)                                         | Flux form submit data empty                        |
| [51-flux-onsubmitsuccess-order.md](./bugs/51-flux-onsubmitsuccess-order.md)                                           | Flux onSubmitSuccess order                         |
| [52-flux-e2e-clickedit-global-query-race.md](./bugs/52-flux-e2e-clickedit-global-query-race.md)                       | Flux E2E clickEdit global query race               |

## Testing (`testing/`)

Manual diagnosis and manual test issue records.

| Document                                                                         | Description                 |
| -------------------------------------------------------------------------------- | --------------------------- |
| [index.md](./testing/index.md)                                                   | Manual test issue index     |
| [00-testing-issue-writing-guide.md](./testing/00-testing-issue-writing-guide.md) | Manual test issue guide     |
| [01-e2e-developer-guide.md](./testing/01-e2e-developer-guide.md)                 | E2E developer guide         |
| [02-cross-project-e2e-debugging.md](./testing/02-cross-project-e2e-debugging.md) | Cross-project E2E debugging |
| [04-flux-dom-selector-reference.md](./testing/04-flux-dom-selector-reference.md) | Flux DOM selector reference |
| [05-flux-debug-diagnostics.md](./testing/05-flux-debug-diagnostics.md)           | Flux debug diagnostics      |
| [06-flux-e2e-adapter-design.md](./testing/06-flux-e2e-adapter-design.md)         | Flux E2E adapter design     |

## Logs (`logs/`)

Development log entries organized by date.

| Document                                        | Description                            |
| ----------------------------------------------- | -------------------------------------- |
| [index.md](./logs/index.md)                     | Daily log writing guide and index      |
| [flux-sync/index.md](./logs/flux-sync/index.md) | Flux source sync history and baselines |

## Plans (`plans/`)

Execution plans with status tracking.

| Document                                                                                                                   | Description                                                             |
| -------------------------------------------------------------------------------------------------------------------------- | ----------------------------------------------------------------------- |
| [Plan authoring and execution](./age-guides/plan-authoring-and-execution.md)                                               | Plan writing guide                                                      |
| [05-deep-audit-fix-plan.md](./plans/05-deep-audit-fix-plan.md)                                                             | Deep-audit fix plan                                                     |
| [06-accessibility-and-i18n-contract-plan.md](./plans/06-accessibility-and-i18n-contract-plan.md)                           | Accessibility and i18n contract plan                                    |
| [07-demo-reference-surface-plan.md](./plans/07-demo-reference-surface-plan.md)                                             | Demo reference surface plan                                             |
| [08-network-resilience-plan.md](./plans/08-network-resilience-plan.md)                                                     | Network resilience plan                                                 |
| [09-form-foundation-plan.md](./plans/09-form-foundation-plan.md)                                                           | Form foundation plan                                                    |
| [12-theme-token-surface-migration-plan.md](./plans/12-theme-token-surface-migration-plan.md)                               | Theme token surface migration plan                                      |
| [15-route-permission-robustness-plan.md](./plans/15-route-permission-robustness-plan.md)                                   | Route permission robustness plan                                        |
| [19-icon-system-governance-plan.md](./plans/19-icon-system-governance-plan.md)                                             | Icon system governance plan                                             |
| [20-theme-system-gaps-plan.md](./plans/20-theme-system-gaps-plan.md)                                                       | Theme system gaps plan                                                  |
| [23-flow-editor-reactive-cost-plan.md](./plans/23-flow-editor-reactive-cost-plan.md)                                       | Flow editor reactive cost plan                                          |
| [27-adversarial-review-contract-state-closure-plan.md](./plans/27-adversarial-review-contract-state-closure-plan.md)       | Adversarial review contract-state closure plan                          |
| [33-remove-plugin-support-plan.md](./plans/33-remove-plugin-support-plan.md)                                               | Remove plugin support plan                                              |
| [44-extension-demo-build-pipeline.md](./plans/44-extension-demo-build-pipeline.md)                                         | Extension demo build pipeline                                           |
| [2026-07-21-0117-1-navigation-unification-nop-app-erp.md](./plans/2026-07-21-0117-1-navigation-unification-nop-app-erp.md) | Navigation unification (nop-app-erp)                                    |
| [2026-07-21-1700-1-ci-integration-entropy-erp.md](./plans/2026-07-21-1700-1-ci-integration-entropy-erp.md)                 | CI integration (entropy/erp)                                            |
| [45-plugin-residue-and-runtime-fault-isolation-plan.md](./plans/45-plugin-residue-and-runtime-fault-isolation-plan.md)     | 清除 plugin-bridge 残留、扩展故障隔离、bootstrap 幂等契约、顶层错误边界 |
| [46-governance-gate-wiring-and-docs-drift-plan.md](./plans/46-governance-gate-wiring-and-docs-drift-plan.md)               | 四个红门禁接入 CI 与可收敛化、分析器盲区修复、owner doc 漂移修正        |

## Analysis (`analysis/`)

Reusable audit and investigation reports.

| Document                                                                                              | Description                                                   |
| ----------------------------------------------------------------------------------------------------- | ------------------------------------------------------------- |
| [2026-10-15-deep-audit-governance/summary.md](./analysis/2026-10-15-deep-audit-governance/summary.md) | 代码 / 架构 / 样式 / 路由 / 扩展 / 测试 / 文档 七维度深度审计 |

## Input (`input/`)

External reference material and design inputs.

## Reading Guide

- **System architecture and vision**: Start with `design/overview.md`
- **Pages and features**: Then proceed to specific `design/` documents
- **Docs ownership and precedence**: `source-of-truth-and-precedence.md`
- **Setup and build**: `references/build-guide.md` for full build instructions
- **Flux sync policy**: `references/flux-sync-spec.md`
- **Extension development**: `design/extension-development-guide.md` with `design/extension-system.md` as reference
- **Flux rendering engine**: `design/overview.md` for the rendering architecture, `design/page-json-extension-point.md` for flux pages
- **Bundle dependency optimization**: `skills/README.md`, `skills/main-bundle-dependency-governance.md`, `design/main-bundle-dependency-spec.md`
- **Backend integration**: `design/backend-integration.md`
- **Extension system**: `design/extension-system.md`, `examples/extension-generator.md`
- **Styling**: `references/style-interaction-guidelines.md`, `design/styling-system-specification.md`
- **Manual diagnosis and test issues**: `testing/index.md`

- `docs/handbook/` - project-authored internal engineering handbook/runbooks/walkthroughs/tutorials (on demand)
