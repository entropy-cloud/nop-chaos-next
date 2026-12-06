---
status: draft
mission: standalone
work-item: 'local:flux-cli-e2e-migration'
verify: [typecheck, build, test, test:flux]
---

# 2026-12-05-1000-flux-cli-e2e-migration-plan flux CLI / flux debugger E2E 迁移

> Source: `docs/analysis/2026-12-05-1000-flux-cli-e2e-migration-assessment.md`
> Related: `docs/backlog/e2e-upgrade-roadmap.md`, `docs/testing/01-e2e-developer-guide.md`, `docs/testing/06-flux-e2e-adapter-design.md`

## Current Baseline

- 本仓库消费 `libs/nop-chaos-flux-mobile-2.tgz`（`apps/main/package.json`），E2E 仍是 Playwright：`playwright.config.ts`、`playwright.flux-prototype.config.ts`、`tests/e2e/` 下 39 个 `.spec.ts`；`pnpm test:e2e` / `pnpm test:e2e:flux-prototype`。
- 上游 `nop-chaos-flux` 在 E4（2026-11-26）删除 Playwright；唯一 bin 是 `flux-test`（`packages/flux-test-server/dist/cli.js`），spec 为 `default async function (ft)` 的 `*.flux-spec.ts`，页内 `ft` driver 绑定 `window.__NOP_DEBUGGER_API__`。
- `ft` 缺内核即抛 `kernel-not-attached`；当前 tarball 无 debugger 代码，且 `@nop-chaos/nop-debugger` / `flux-test-driver` / `flux-test-server` 均不在 tarball 内。
- 宿主调试通道为 `apps/main/src/flux/fluxDebug.ts` 的 `window.__fluxDebug`；`phase: 'diagnostic'` 由 `apps/main/src/flux/adapter.ts:352-375` 写入，`tests/e2e/flux-schema-diagnostics.spec.ts` 用它冻结 schema 编译诊断门禁。
- `scripts/repack-flux-and-refresh.sh`、`scripts/refresh-libs-deps.sh`、`tools/pack-sdks.mjs` 仍硬编码 `nop-chaos-flux-0.1.0.tgz`；直接执行 `pnpm refresh:flux` 会从 `mobile-2` 降级。
- 本次未运行任何测试；以上为文件系统与源码调查结果，不宣称绿色结果。
- 用户裁定：范围 = 全部 39 个 spec；最终状态不保留 Playwright；本次产出为文档（不执行代码改动）。

## Goals

- 39 个 E2E spec 全部以 `*.flux-spec.ts` 运行在 `flux-test` 上，仓库不再依赖 `@playwright/test`、`playwright.config.ts` 或 `pnpm test:e2e*` 脚本。
- 宿主暴露 `__NOP_DEBUGGER_API__`，`ft` 与 `ft.expect.cid` 可用；**打包与启用分离**：debugger + integration test support 产物必须进 `dist` 并复制到 nop-entropy（test support 单独 JAR），启用由运行时参数控制，默认不启用不等于不打包。
- `__fluxDebug` 的诊断信息先桥接到内核事件，再在内核诊断能力证明等价后移除，期间零诊断门禁不出现空窗。
- `pnpm typecheck`、`pnpm build`、`pnpm test`、全量 `flux-test` 均通过，并在日志中按实际执行范围记录结果。
- owner 文档（testing/design/guides/AGENTS）描述替换后的真实状态，无 Playwright 残留叙事。

## Non-Goals

- 上游 `nop-chaos-flux` 只做最小组织（保持包可构建 / 产 dist / 能产出原始包），不规定最终拆分；**打包链由本仓库自己补齐，不要求改上游**；上游文档中仍写 Playwright 的漂移只在本仓库文档中标注真实契约。
- 不迁移下游 `nop-entropy-e2e` / `nop-app-erp` 的 Playwright 测试；它们属各自项目 scope。
- 不引入新的视觉基线/截图比对体系；视觉断言沿用 `ft.screenshot` 与既有语义断言。
- 不改变主 `nop-web-site` JAR 的运行时默认值；debugger / test support 的启用仅由运行时参数开启，但产物必须存在于 dist / 独立 JAR 中。
- 不在本次交付中提交代码；本次只交付评估文档、本计划和日志。

## Task Route

- Type: `implementation-only change`（含 CI/依赖与测试基础设施变更）
- Owner Docs: `docs/testing/01-e2e-developer-guide.md`、`docs/testing/02-cross-project-e2e-debugging.md`、`docs/testing/04-flux-dom-selector-reference.md`、`docs/testing/05-flux-debug-diagnostics.md`、`docs/testing/06-flux-e2e-adapter-design.md`、`docs/design/e2e-shared-infrastructure.md`、`docs/design/e2e-frontend-mode.md`、`docs/references/flux-sync-spec.md`、`AGENTS.md`
- Skill Selection Basis: 无需求澄清或架构决策技能适用；迁移事实与取舍已固化在 assessment 文档。执行阶段若涉及提交，使用 `nop-git` 技能。

## Infrastructure And Config Prereqs

- 端口：flux-test 默认 `http://127.0.0.1:4175`，与本仓库 Playwright 默认一致；迁移期间需提供 4175 dev/preview 启动包装（runner 不自启 server）。
- 依赖：`@nop-chaos/flux-test-server`、`@nop-chaos/flux-test-driver`、`@nop-chaos/nop-debugger` 必须**打包进 dist 并复制到 nop-entropy**（当前 `private: true` 且不在 `@nop-chaos/flux` tarball 内，需补打包链）；test support 单独成 JAR，启用由运行时参数控制。
- 复制链：`apps/main/dist` → `scripts/sync-site.sh` → `../nop-entropy/nop-frontend-support/nop-web-site/.../META-INF/resources/` → `nop-web-site` JAR；单独 test-support JAR 放到 `nop-entropy/nop-frontend-support` 下，artifactId / 模块名 / 运行时参数名须定案，**不并入主 `nop-web-site`**。
- 升级源：最新 `nop-chaos-flux` 工作树；tarball 刷新与 source sync 分别记录，不得混用。
- 回滚策略：迁移期保留旧 spec 文件于 `_tmp/` 快照（gitignored）直至全量验证通过；最终状态不保留 Playwright。
- 验证命令绑定：`typecheck` = `pnpm typecheck`；`build` = `pnpm build`；`test` = `pnpm test`；`test:flux` = `pnpm test:flux -- --dir tests/e2e/flux`（需应用已运行于 4175）。

## Phase 1 — 升级前置：修复 tarball 漂移并完成基线验证

Targets: `package.json`, `pnpm-lock.yaml`, `apps/main/package.json`, `scripts/import-flux-to-libs.sh`, `scripts/repack-flux-and-refresh.sh`, `scripts/refresh-libs-deps.sh`, `tools/pack-sdks.mjs`, `libs/README.md`, `docs/references/flux-sync-spec.md`, `docs/logs/flux-sync/2026/12-05.md`

Skill: none

- [ ] Fix: 把三个脚本与 `tools/pack-sdks.mjs` 中硬编码的 `nop-chaos-flux-0.1.0.tgz` 改为显式可配置的最新包路径（参数或 env），并声明默认值必须等于 `apps/main/package.json` 当前 specifier，消除 `pnpm refresh:flux` 的降级路径。
- [ ] Add: 从最新上游打包并导入 flux tarball；在 `docs/logs/flux-sync/2026/12-05.md` 记录上游 commit、包路径、时间与同步范围。
- [ ] Fix: 更新 `libs/README.md` 与 `docs/references/flux-sync-spec.md` 中只写旧 tarball 名的契约描述，使其与实际消费包一致（不写 changelog）。
- [ ] Proof: 升级后执行 `pnpm typecheck && pnpm build && pnpm test && pnpm test:e2e`，在 `## Verification` 记录 scoped 结果；未执行不得报绿。

Exit Criteria:

- [ ] `pnpm refresh:flux` 不再把 app 从最新 tarball 降级到 `0.1.0`。
- [ ] 升级后现有 Playwright 套件与单测基线通过（或逐条登记真实失败，不得静默跳过）。
- [ ] `libs/README.md`、`docs/references/flux-sync-spec.md` 与实际包路径一致；无 owner-doc 漂移。

## Phase 2 — 宿主 debugger 内核接入与 fluxDebug 桥接

Targets: `apps/main/package.json`, `apps/main/vite.config.ts`, `apps/main/src/flux/`, `packages/e2e-shared/src/debugFlux.ts`, `docs/testing/05-flux-debug-diagnostics.md`

Skill: none

- [ ] Decision: 定案打包细节——debugger 产物放入 `apps/main/dist` 的具体子路径并确保 `scripts/sync-site.sh` 携带；integration test support 单独 JAR 的 artifactId、`nop-entropy/nop-frontend-support` 下的模块名、对 packaged flux engine 的依赖声明、运行时参数名；**test-support 位置=`nop-frontend-support` 下单独 JAR，不并入 `nop-web-site`（已裁定）**；打包/拆分逻辑由 `nop-chaos-next` 完全控制，**本项目自己补打包链**：复用上游已有 `build` 产出的 `dist` 或 `dist-packages` tarball，在本仓库 `scripts/` staging 后 re-pack；**不要求改 `nop-chaos-flux`**。若确需上游仅补最小组织（已可构建/能 pack），不接管本仓库拆分。**打包必须存在，启用仅运行时参数控制**。
- [ ] Add: 打包 `@nop-chaos/nop-debugger`（+ test support 三包）进 `dist`，由 `scripts/sync-site.sh` 复制链保证进入 nop-entropy；**产物存在性是硬性验证项，不因默认不启用而省略**；**打包链由本仓库自己补齐**。
- [ ] Fix: flux debugger 从 `nop-web-site` 剥离为单独 artifact/JAR `nop-frontend-support/nop-flux-debugger`（已定案）；仍必须存在于 `apps/main/dist` + 复制到 nop-entropy + 运行时参数启用；不并入 `nop-web-site`。
- [ ] Add: `createNopDebugger({ id, exposeAutomationApi: true })` + `installNopDebuggerWindowFlag`，使 `window.__NOP_DEBUGGER_API__` 在页面加载前可用；暴露由运行时参数控制，默认不启用，但不影响产物打包。
- [ ] Fix: 保留 `__fluxDebug`，增加 `fluxDebugSink` 注册表并在 `recordFluxDebug` / `recordFluxDiagnostic` 时通知 sink；保留 `assertNoFluxSchemaDiagnostics` 门禁直到内核诊断等价性验证通过。**注**：已实测 `nop-debugger` controller 无公开的 kernel-event emit API，内核事件靠 `controller.plugin` / `decorateEnv` / `onActionError` 喂入；“`__fluxDebug`→内核事件转发”不能假设；内核事件是否覆盖 `phase:'diagnostic'` schema 诊断需单测验证。
- [ ] Add: 单测证明开关关闭时无内核全局、开启时 `getLatestFailedRequest` / `queryEvents` 可读到桥接事件。
- [ ] Proof: `pnpm --filter @nop-chaos/main exec vitest run src/flux/` 与 `pnpm typecheck` 通过，结果记入 `## Verification`。
- [ ] Fix: 更新 `docs/testing/05-flux-debug-diagnostics.md` 为桥接后的真实调试路径，删除过时实现位置描述。

Exit Criteria:

- [ ] `ft.kernel.attached === true` 在运行时参数开启下成立；运行时参数关闭时页面不暴露 `__NOP_DEBUGGER_API__`，但 debugger 产物仍存在于 dist / 复制目标。
- [ ] debugger 产物必须出现在 `dist` 并随 `scripts/sync-site.sh` 进入 nop-entropy；integration test support 单独成 JAR，放到 `nop-entropy/nop-frontend-support` 下，不并入主 `nop-web-site`；启用仅由运行时参数控制。
- [ ] 至少一个 schema diagnostic 同时可从宿主 `window.__fluxDebug` 与内核 API 读到，门禁无空窗（未验证前保留 `assertNoFluxSchemaDiagnostics`，不删门禁）。
- [ ] `docs/testing/05-flux-debug-diagnostics.md` 与实现一致。

## Phase 3 — flux-test 运行器骨架与三 spec 试点

Targets: `package.json`, `.github/workflows/e2e.yml`, `tests/e2e/`, `scripts/`, `docs/testing/01-e2e-developer-guide.md`

Skill: none

- [ ] Add: 新增 `test:flux` 脚本（`flux-test --spec` / `--dir`）与 4175 启动包装；CI 增加 flux-test job，reporter 用 `list,junit=...,html=<dir>`，产物写入 `--runs-dir`。
- [ ] Decision: 定案 `page.route` 的替代策略（宿主 mock 层 / gateway intercept / `ft.addInitScript`），并写入 owner doc；禁止把 Playwright mock 语义悄悄降级。
- [ ] Add: 迁移三个试点 spec：`flux-adapter.spec.ts`、`flux-readiness-contracts.spec.ts`、`flux-schema-diagnostics.spec.ts` → `tests/e2e/flux/*.flux-spec.ts`；按 handbook 映射 `goto`/locator/等待/断言/诊断，使用 `ft.expect.cid` 与内核白盒 API。
- [ ] Fix: 用 `ft.errors()` + 内核 `queryEvents({ kind: 'error' })` 重建 Playwright 的 console/page error 门禁。
- [ ] Proof: `pnpm test:flux -- --spec tests/e2e/flux/<pilot>.flux-spec.ts --base-url http://127.0.0.1:4175` 三个试点全部通过；Console `/__flux_test__` 与 reporter 产物存在。
- [ ] Fix: 更新 `docs/testing/01-e2e-developer-guide.md` 的“三种测试模式”与调试章节为 flux-test 运行面（描述当前状态，不写迁移史）。

Exit Criteria:

- [ ] 三个试点 spec 在 flux-test 上通过，且不依赖 Playwright 夹具或 `page.route`。
- [ ] CI 可运行 flux-test job 并产出报告；`test:flux` 命令冷启动可执行。
- [ ] mock 替代策略与 error 门禁策略已落文档。

## Phase 4 — 全量 39 spec 迁移与 Playwright 退出

Targets: `tests/e2e/`, `packages/e2e-shared/`, `playwright.config.ts`, `playwright.flux-prototype.config.ts`, `package.json`, `pnpm-lock.yaml`, `.github/workflows/e2e.yml`, `tsconfig.json`

Skill: none

- [ ] Fix: 迁移其余 36 个 spec 到 `tests/e2e/flux/*.flux-spec.ts`；禁止链式 locator、`networkidle`/`waitForTimeout`、Playwright 专用断言；hash 跳转采用 `/#/` bounce 语义。
- [ ] Fix: 把非 flux 页面（登录、flow-editor、布局、i18n、extension demo）的 spec 改写成 `ft` API；保留其业务断言强度，不得用更弱断言替换。
- [ ] Decision: 定案 `e2e-shared` 最终形态（删除 / 冻结为下游历史副本 / 改为 ft 版），并登记下游同步影响；本仓库不再从该包导入 Playwright 相关模块。
- [ ] Fix: 删除 `playwright.config.ts`、`playwright.flux-prototype.config.ts`、`@playwright/test` 依赖与 `test:e2e*` 脚本；CI 只保留 flux-test job。
- [ ] Proof: `rg -n "@playwright/test|playwright\\.config|test:e2e" apps packages tests scripts .github package.json` 在源码与配置中零命中（历史文档除外）；`pnpm test:flux -- --dir tests/e2e/flux` 全量通过。
- [ ] Proof: `pnpm typecheck && pnpm build && pnpm test && pnpm lint` 全量通过，结果记入 `## Verification`。

Exit Criteria:

- [ ] 39 个 spec 全部在 flux-test 上运行并通过；仓库无 Playwright 运行面残留。
- [ ] 内核诊断等价性验证通过后，移除 `__fluxDebug` 桥接的临时兼容层。
- [ ] 全量验证为真实执行结果；scoped 通过必须显式标注范围，不得报全绿。

## Phase 5 — 文档收口、下游告示与验证记录

Targets: `AGENTS.md`, `docs/index.md`, `docs/testing/01-e2e-developer-guide.md`, `docs/testing/02-cross-project-e2e-debugging.md`, `docs/testing/04-flux-dom-selector-reference.md`, `docs/testing/06-flux-e2e-adapter-design.md`, `docs/design/e2e-shared-infrastructure.md`, `docs/design/e2e-frontend-mode.md`, `docs/logs/2026/12-05.md`

Skill: none

- [ ] Fix: 更新全部 owner doc 为 flux-test 当前状态；normative 文档不写“曾经用 Playwright”的演变叙事，历史只保留在 assessment 与日志。
- [ ] Fix: 在 `docs/testing/02-cross-project-e2e-debugging.md` 增加本仓库已切 flux-test、下游仍用 Playwright 的边界告示；不代下游修改测试。
- [ ] Add: 在 `docs/logs/2026/12-05.md` 追加决策与最终验证记录，明确实际执行范围与 green/scoped 状态。
- [ ] Proof: `node tools/check-doc-references.mjs`、`node tools/check-doc-timeliness.mjs`、`pnpm format:check` 通过，结果记入 `## Verification`。
- [ ] Follow-up: 在 `docs/backlog/e2e-upgrade-roadmap.md` 注册本计划对应的 work item；触发条件 = 计划进入 active 前，由协调会话登记，本计划不代替 roadmap 写入。

Exit Criteria:

- [ ] AGENTS.md 与 docs 目录中所有与 E2E 运行器/调试相关的描述与实际代码一致。
- [ ] docs 门禁脚本与 format check 通过；日志含实际验证结论。

## Draft Review Record

## Verification

## Closure

## Deferred But Adjudicated

### 下游 Playwright 套件迁移

- Classification: `out-of-scope improvement`
- Why Not Blocking Closure: 下游项目是独立仓库，用户裁定本次范围仅本仓库；其 e2e-shared vendored 副本保持可用。
- Successor Required: yes — 下游各自建立迁移计划后执行。

### 上游文档漂移

- Classification: `watch-only residual`
- Why Not Blocking Closure: 上游 `flux-guide/13-testing.md` 等仍写 Playwright；本仓库不修改上游，只在本仓库 owner doc 中陈述真实契约。
- Successor Required: no。

### flux-test runner 自持 dev server

- Classification: `watch-only residual`
- Why Not Blocking Closure: 上游已登记为 infra finding；本仓库用 4175 启动包装解决，不依赖上游修复。
- Successor Required: no。
