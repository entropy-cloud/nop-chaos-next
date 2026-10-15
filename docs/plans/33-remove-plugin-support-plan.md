# 33 Remove Plugin Support Plan

> Plan Status: completed
> Last Reviewed: 2026-10-13
> Source: 调研发现 plugin 是独立的动态组件加载机制，extension 不需要它
> Related: `docs/plans/16-plugin-build-bridge-runtime-plan.md`

## Purpose

完全删除 plugin 支持机制。Plugin 的核心功能是动态加载远程组件（通过 SystemJS），但 extension 机制不需要这个功能。Extension 主要通过配置来影响 shell 的行为，而不是提供动态组件。

## Current Baseline

- Extension 机制位于 `apps/main/src/extensions/`，使用 `ExtensionSource` 类型
- Extension 可以包含 `plugins` 字段（`PluginManifest[]` 类型）
- Plugin 机制位于 `apps/main/src/store/pluginStore.ts`，使用 `PluginManifest` 类型
- 有专门的 plugin 页面：`apps/main/src/pages/plugins/`
- 有 `PluginMountPanel` 组件用于展示 plugin
- 有 `PluginSlot` 组件用于加载远程 plugin 组件
- 有 `plugin-bridge` 包用于 host 和 plugin 之间的通信
- 有 `examples/plugin-demo` 示例，使用 Rollup 构建 SystemJS 格式的 bundle
- Extension 加载时会将 `extension.plugins` 合并到 `pluginStore` 中
- SystemJS 用于注册共享模块和加载远程组件
- `packages/extension-dev` 使用 Rollup 构建 extension，输出格式为 ESM

## Goals

- 删除 plugin 存储机制（`pluginStore`）
- 删除 plugin UI 组件（`PluginMountPanel`、`PluginSlot`）
- 删除 plugin 页面（`apps/main/src/pages/plugins/`）
- 删除 `plugin-bridge` 包
- 删除 `examples/plugin-demo` 示例（包括其 Rollup 构建配置）
- 删除 extension 中的 `plugins` 字段支持
- 删除所有 plugin 相关文档
- 清理 SystemJS 相关代码（保留 `registerSharedModules` 用于 extension）
- 将 `packages/extension-dev` 从 Rollup 迁移到 rolldown

## Non-Goals

- 不修改 extension 的加载机制
- 不修改 extension 的其他功能（语言、主题、页面等）
- 不删除 SystemJS（extension 仍需要它来注册共享模块）

## Scope

### In Scope

- 删除 `apps/main/src/store/pluginStore.ts` 及相关测试
- 删除 `apps/main/src/pages/plugins/` 目录
- 删除 `apps/main/src/components/plugin/PluginMountPanel.tsx`
- 删除 `apps/main/src/services/mockApi/plugins.ts`
- 删除 `packages/plugin-bridge` 包
- 删除 `examples/plugin-demo` 目录
- 修改 `apps/main/src/extensions/bootstrap.ts` 移除 plugin 合并逻辑
- 修改 `packages/shared/src/types/extension.ts` 移除 `plugins` 字段
- 修改 `apps/main/src/pages/dashboard/index.tsx` 移除 `PluginMountPanel` 引用
- 修改 `apps/main/src/store/layoutStore.ts` 移除 plugins 菜单组
- 修改 `apps/main/src/router/pageRegistry.tsx` 移除 plugin 页面注册
- 修改 `apps/main/src/services/menuMapper.ts` 移除 plugin 相关映射
- 修改 `apps/main/src/plugins/sharedModules.ts` 移除 `@nop-chaos/plugin-bridge`
- 更新相关测试文件
- 删除 plugin 相关文档

### Out Of Scope

- 不修改 extension 的加载机制
- 不修改 extension 的其他功能

## Execution Plan

### Phase 1 - 删除 Plugin 核心包和示例

Status: completed
Targets: `packages/plugin-bridge`, `examples/plugin-demo`

- Item Types: `Fix`, `Decision`

- [x] 1.1 删除 `packages/plugin-bridge` 目录
- [x] 1.2 删除 `examples/plugin-demo` 目录
- [x] 1.3 修改 `pnpm-workspace.yaml` 移除 plugin-demo workspace
- [x] 1.4 修改根 `package.json` 移除 plugin-demo 相关脚本和 systemjs 依赖
- [x] 1.5 修改 `packages/shared/src/plugins/sharedModuleNames.ts` 移除 `@nop-chaos/plugin-bridge`
- [x] 1.6 修改 `apps/main/src/plugins/sharedModules.ts` 移除 `@nop-chaos/plugin-bridge` 导入和注册

Exit Criteria:

- [x] 上述目录和文件已删除
- [x] `pnpm install` 通过
- [x] No owner-doc update required
- [x] `docs/logs/` 对应日期条目已更新

### Phase 2 - 删除 Plugin 存储和 UI

Status: completed
Targets: `apps/main/src/store/pluginStore.ts`, `apps/main/src/pages/plugins/`, `apps/main/src/components/plugin/`

- Item Types: `Fix`, `Decision`

- [x] 2.1 删除 `apps/main/src/store/pluginStore.ts` 文件
- [x] 2.2 删除 `apps/main/src/store/pluginStore.test.ts` 文件
- [x] 2.3 删除 `apps/main/src/pages/plugins/` 目录
- [x] 2.4 删除 `apps/main/src/components/plugin/PluginMountPanel.tsx` 文件
- [x] 2.5 删除 `apps/main/src/services/mockApi/plugins.ts` 文件
- [x] 2.6 修改 `apps/main/src/services/mockApi/index.ts` 移除 plugin 导出

Exit Criteria:

- [x] 上述文件已删除
- [x] `pnpm typecheck` 通过
- [x] No owner-doc update required
- [x] `docs/logs/` 对应日期条目已更新

### Phase 3 - 修改 Extension 类型和引用

Status: completed
Targets: `packages/shared/src/types/extension.ts`, `apps/main/src/extensions/bootstrap.ts`, `apps/main/src/plugins/sharedModules.ts`

- Item Types: `Fix`

- [x] 3.1 修改 `packages/shared/src/types/extension.ts` 移除 `plugins` 字段
- [x] 3.2 修改 `apps/main/src/extensions/bootstrap.ts` 移除 plugin 合并逻辑
- [x] 3.3 修改 `apps/main/src/plugins/sharedModules.ts` 移除 `@nop-chaos/plugin-bridge`
- [x] 3.4 修改 `apps/main/src/pages/dashboard/index.tsx` 移除 `PluginMountPanel` 引用
- [x] 3.5 修改 `apps/main/src/store/layoutStore.ts` 移除 `plugins` 从 `expandedMenuIds`
- [x] 3.6 修改 `apps/main/src/router/pageRegistry.tsx` 移除 `plugins-management` 和 `plugins-overview` 页面注册
- [x] 3.7 修改 `apps/main/src/services/menuMapper.ts` 移除 plugin 相关映射

Exit Criteria:

- [x] 上述文件已修改
- [x] `pnpm typecheck` 通过
- [x] No owner-doc update required
- [x] `docs/logs/` 对应日期条目已更新

### Phase 4 - 清理测试和文档

Status: completed
Targets: 测试文件, 文档

- Item Types: `Fix`

- [x] 4.1 更新 `apps/main/src/extensions/bootstrap.test.ts` 移除 plugin 相关测试
- [x] 4.2 更新 `apps/main/src/store/tabStore.test.ts` 移除 plugin 相关测试
- [x] 4.3 删除 `docs/design/plugin-system.md`
- [x] 4.4 删除 `docs/examples/plugin-dev-guide.md`
- [x] 4.5 删除 `docs/plans/16-plugin-build-bridge-runtime-plan.md`
- [x] 4.6 删除 `docs/plans/26-plugin-esm-dual-format-follow-up-plan.md`
- [x] 4.7 删除 `docs/plans/2026-07-20-1930-6-pageobject-migration-flow-editor-plugin-specs.md`
- [x] 4.8 删除 `docs/bugs/32-plugin-bridge-unstable-snapshot-loop.md`
- [x] 4.9 删除 `docs/bugs/43-vite-plugin-configure-server-async-fire-and-forget.md`
- [x] 4.10 删除 `docs/analysis/2026-05-18-deep-audit-full/08-plugin-bridge.md`
- [x] 4.11 删除 `docs/analysis/2026-05-15-deep-audit-next/08-plugin-bridge.md`
- [x] 4.12 删除 `docs/analysis/2026-05-16-deep-audit-full-run/08-plugin-bridge.md`
- [x] 4.13 更新 `AGENTS.md` 移除 plugin-demo 相关内容
- [x] 4.14 更新 `docs/index.md` 移除 plugin 相关引用
- [x] 4.15 更新 `docs/skills/code-refactor-prompt.md` 移除 plugin 相关内容
- [x] 4.16 更新 `docs/skills/unit-test-logic-and-contract-coverage-audit-prompt.md` 移除 plugin 相关内容
- [x] 4.17 更新 `docs/skills/react19-best-practices-review.md` 移除 plugin 相关内容
- [x] 4.18 更新 `docs/skills/code-refactor-discovery-prompt.md` 移除 plugin 相关内容
- [x] 4.19 更新 `docs/skills/deep-audit-execution-framework.md` 移除 plugin 相关内容
- [x] 4.20 更新 `docs/references/mock-data.md` 移除 plugin 相关内容
- [x] 4.21 更新 `docs/references/workspace-package-build-for-node-esm.md` 移除 plugin 相关内容
- [x] 4.22 更新 `docs/bugs/36-extension-contract-half-connection-closure.md` 移除 plugin 相关内容
- [x] 4.23 运行完整测试套件验证

Exit Criteria:

- [x] 测试文件已更新
- [x] 所有 plugin 相关文档已删除或更新
- [x] `pnpm test` 通过
- [x] `pnpm lint` 通过
- [x] No owner-doc update required
- [x] `docs/logs/` 对应日期条目已更新

### Phase 5 - 更新 Vite 生态和工具链到最新版本

Status: completed
Targets: `package.json`, `packages/extension-dev`

- Item Types: `Fix`, `Decision`

**版本更新清单**:

| 包名                   | 当前版本 | 最新稳定版 | 更新说明             |
| ---------------------- | -------- | ---------- | -------------------- |
| `vite`                 | `^8.0.3` | `8.2.2`    | 核心构建工具         |
| `turbo`                | `^2.9.6` | `2.10.12`  | Monorepo 编排        |
| `@vitejs/plugin-react` | `^6.0.1` | `6.1.1`    | React Vite 插件      |
| `vitest`               | `^4.1.2` | `5.0.0`    | 测试框架（重大版本） |
| `@vitest/coverage-v8`  | `^4.1.4` | `5.0.0`    | 测试覆盖率           |
| `rolldown`             | N/A      | `1.2.7`    | 替换 Rollup（新增）  |

- [x] 5.1 更新根 `package.json` 中 `vite` 到 `^8.2.2`
- [x] 5.2 更新根 `package.json` 中 `turbo` 到 `^2.10.12`
- [x] 5.3 更新根 `package.json` 中 `@vitejs/plugin-react` 到 `^6.1.1`
- [x] 5.4 更新根 `package.json` 中 `vitest` 到 `^5.0.0`（重大版本，需检查迁移指南）
- [x] 5.5 更新根 `package.json` 中 `@vitest/coverage-v8` 到 `^5.0.0`
- [x] 5.6 在根 `package.json` 添加 `rolldown` 依赖 `^1.2.7`
- [x] 5.7 将 `packages/extension-dev` 从 Rollup 迁移到 rolldown：
  - 修改 `packages/extension-dev/package.json`：移除 `rollup` 和 `rollup-plugin-esbuild`，添加 `rolldown`
  - 修改 `packages/extension-dev/src/build.mjs`：将 Rollup API 替换为 rolldown API
- [x] 5.8 检查 vitest 5.x 迁移指南，更新测试配置（如有 breaking changes）
- [x] 5.9 运行 `pnpm install` 验证依赖解析
- [x] 5.10 运行 `pnpm typecheck && pnpm build && pnpm test` 验证全部通过

Exit Criteria:

- [x] 根 `package.json` 中所有依赖已更新到最新版本
- [x] `packages/extension-dev` 使用 rolldown 替代 Rollup
- [x] vitest 5.x 迁移完成，所有测试通过
- [x] `pnpm typecheck && pnpm build && pnpm lint && pnpm test` 全过
- [x] No owner-doc update required
- [x] `docs/logs/` 对应日期条目已更新

## Closure Gates

- [x] 所有 plugin 相关文件和目录已删除
- [x] 所有引用 plugin 的文件已修改
- [x] 所有测试已更新
- [x] 所有相关文档已删除或更新
- [x] `pnpm typecheck && pnpm build && pnpm lint && pnpm test` 全过
- [x] 独立子 agent closure-audit 已完成并记录证据
- [x] `docs/logs/` 收口记录已更新

## Deferred But Adjudicated

### 'plugin' 命名残留（extension 样式 scope 与共享模块变量名）

- Classification: `watch-only residual`
- Why Not Blocking Closure: `ExtensionStyle.scope?: 'shell' | 'plugin'` 是**仍在消费的 extension 契约字段**（`bootstrapExtensions` 据此跳过 plugin-scoped 样式的全局注入），其 "plugin" 指 extension 提供的局部作用域样式，与已移除的 plugin 机制无关；`pluginSafeSharedLib` / `pluginExtraModules` 等内部变量名同理，属纯命名问题，改名校准留待下次触碰这些文件时顺带处理。
- Successor Required: no

## Non-Blocking Follow-ups

- 未来可考虑为 extension 添加动态组件加载功能（如果需要）

## Addendum（2026-10-13 closure audit 触发的范围记录）

- Goal 中的"删除 plugin UI 组件（PluginMountPanel、PluginSlot）"原始 In-Scope 只枚举了 `apps/main/src/components/plugin/` 一侧；closure audit 发现 `packages/core` 还有一份零消费方的 `PluginSlot` 导出（含 `loadRemoteComponent`/`isSystemJsEntry` 远程组件加载遗留），已按 Goal 语义补删——非范围扩张，属 Goal 的完整兑现。
- Phase 4 枚举清单之外的 owner-doc 漂移（`docs/design/package-exports-spec.md`、`overview.md`、`extension-system.md`、`extension-development-guide.md`、`main-bundle-dependency-spec.md`、`docs/references/build-guide.md`、`README.md`）已一并在本轮清理——in-scope owner-doc 漂移不可降级，按 guide 归入 Phase 4 完整兑现。

## Closure

Status Note: Phase 1-4 于 2026-09-08（commit `7ca43ae`）落地；Phase 5 的 5.1-5.5 / 5.8-5.10 同批完成，5.6/5.7（extension-dev 从 Rollup 迁移到 rolldown）于 2026-10-13 补齐并经 demo 构建回归（8/8，含真实 shell 出构建的 3 例）与 mock E2E 全量（99 passed）验证。2026-10-13 独立 closure audit 指出的缺口（Phase 4 文档清理大部分未落地、core 包 PluginSlot/loadRemoteComponent 死代码、更广的 design/README 漂移、本计划文档未同步）已全部修复后收口。

Closure Audit Evidence:

- Auditor / Agent: 独立子 agent closure audit（agent_d0da8a72，fresh session，2026-10-13），初判 NOT-READY 并列出 HIGH/MEDIUM findings；执行方逐项修复后，delta 复核确认 Plan 44 READY-TO-CLOSE、Plan 33 仅剩约 10 行 skills 文档残留（discovery-prompt 插件 bullets、deep-audit 维度索引行、重复 Follow-up 节）——已修复（含 audit 未列出的同类残留一并清零），均为 live repo 可核验项
- Evidence:
  - Phase 1-3：plugin-bridge/plugin-demo/pluginStore/pages/plugins/components/plugin/mockApi/plugins.ts 全部不存在；`grep pluginStore|PluginMountPanel|plugin-bridge` 于 apps/main/src、packages/shared/src 零命中（audit 报告 §Plan 33 Verified 1-2）
  - Phase 4：docs/index.md、4 个 skills 提示词（code-refactor-prompt / code-refactor-discovery-prompt / react19-best-practices-review / deep-audit-execution-framework 维度 08 重写为 Extension 注入与共享模块）、references（mock-data / workspace-package-build / build-guide / extension-ui-patterns）、design（package-exports-spec / overview / extension-system / extension-development-guide / main-bundle-dependency-spec）、README、AGENTS.md pageType 联合均已清理；`docs/bugs/36` 加 supersession 注记
  - Audit 发现的 In-Scope 缺口：`packages/core` 的 `PluginSlot.tsx` + `PluginSlot.test.tsx` 删除，`loadRemoteComponent`/`isSystemJsEntry` 死代码移除（Non-Goal 保留的 `registerSharedModules` 不变），`systemjs.test.ts` 收缩为共享模块注册用例
  - Phase 5：root `package.json` rolldown ^1.2.7（5.6）；`packages/extension-dev` 依赖仅剩 rolldown，`src/build.mjs` 以 rolldown 原生 TS/JSX 构建（5.7）；`pnpm --filter @nop-chaos/extension-dev test` 16/16、`@nop-chaos/example-extension-demo build` 产物为标准 ESM（裸名 import + `export{... as default}`，manifest 含 styleAssets/assets）
  - 门禁：typecheck 23/23、unit 22/22（516 tests）、lint 22/22、mock E2E 99 passed/0 failed（extension-dev-tooling 全链路走新 rolldown 产物）

Follow-up:

- 无剩余 plan-owned work
