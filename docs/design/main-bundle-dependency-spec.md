# apps/main Bundle Dependency Spec

> 当前仓库的项目级依赖规划与约束说明。描述 `apps/main` 的真实包边界、chunk 分层、构建门禁和已验证规则。通用分析方法见 `../skills/main-bundle-dependency-governance.md`。

## 1. Scope

本文件只讨论当前仓库，尤其是 `apps/main`：

- workspace 包依赖层级
- 外部 `file:` / tarball 依赖的运行时治理
- chunk 分层与命名规则
- 构建门禁与分析脚本
- 已验证的减包与隔离规则

本文件是当前生效规范，不记录历史演进过程。

## 2. Current Package Layers

源码依赖层级：

1. `@nop-chaos/shared`
2. `@nop-chaos/ui`
3. `@nop-chaos/core` / `@nop-chaos/plugin-bridge`
4. `@nop-chaos/main`

外部 file/tarball 包重点包括：

- `@nop-chaos/flux`

当前这些外部 tarball 依赖统一从仓库内 `libs/*.tgz` 解析，而不是直接依赖 sibling repo 路径；这样 `pnpm install` / `pnpm build` 不再要求 `../nop-chaos-flux` 在场。更新上游基线时，再通过导入脚本刷新 `libs/`。

说明：

- `@nop-chaos/ui` 实际来源于 `flux-lib/ui`，但在规划层仍属于稳定基础 workspace 包
- `Flux` 渲染引擎是当前 bundle 治理中的重点能力族

## 3. Current Chunk Layers

当前 `apps/main` 采用以下 chunk 层级：

1. `runtime`
2. `vendor-*`
3. `pkg-*`
4. `host-*` / `shell-core`
5. `page-*`
6. `facade` / `entry`

禁止的典型关系：

- `page -> page` 共享运行时
- `host -> page`
- `vendor -> host`
- `workspace -> host/page`

## 4. Shared Tooling

核心共享逻辑位于：

- `scripts/main-bundle-utils.mjs`
- `scripts/main-bundle-utils.d.mts`

当前已收口的职责：

- workspace 根识别：`apps/*`、`packages/*`、`examples/*`、`flux-lib/*`
- `apps/main` 外部依赖识别
- 包到 chunk 的稳定命名
- 外部运行时 override 目标解析
- `apps/main` 路径到 chunk 组的统一规则 `getMainChunkGroupName()`

要求：

- 若某条规则已被反复验证稳定，应优先沉淀到这里
- `apps/main/vite.config.ts` 应尽量只保留调用和拼装，不长期承载零散经验逻辑

选择这一做法的原因：

- 规则落实到脚本工具后，分析器、构建配置、文档才容易保持一致
- 若只写在 `vite.config.ts`，规则容易演变为局部经验，不易复用和校验

## 5. Current Stable Chunk Rules

当前已固化的 `apps/main` 规则包括：

### 5.1 Host Shared State and Runtime

- `src/config/*`、`src/services/*`、`src/store/*`、`src/styles/*` -> `host-app-state`
  （`src/styles/*` 必须分组：未分组 CSS 被非 entry 的组内模块静态导入时，会被
  rolldown 拆成独立 JS facade，触发 `analyze:chunks` 的 `reverse-layer-import` 违规）
- `src/flux/*` -> `host-flux-runtime`
- `src/main.tsx`、`src/App.tsx` -> `host-entry`
- `src/router/AppShell*` -> `shell-core`

### 5.2 Flux Engine Loading Contract

- flux 是唯一渲染引擎，宿主**静态引入**（`sharedModules` 同步注册整个
  `SHARED_MODULE_NAMES` 契约；`RouteRenderer` 直接渲染 `FluxRouteRenderer`，
  无 lazy/Suspense 边界）。
- 重库按需加载由上游交付面承担：`@nop-chaos/flux` tgz 以 `codeSplitting` 打包，
  echarts/recharts/three 等重实现只被包内异步 chunk
  （`echarts-setup-*` / `chart-renderer-*` / `three-canvas-*`…）引用，
  上游 `check-flux-bundle-pack.mjs` 守护该契约（主 chunk 禁止静态导入重库）。
- 宿主分组规则：flux 包内**非 `index.js` / 非 CSS** 的 dist 文件逐文件独立成组
  （`pkg-flux-async-*`），防止包内动态 chunk 与主 chunk 合并后边界坍缩；
  包内共享代码 chunk（renderer-helpers / render-nodes 等）被主入口静态需要，
  随引擎急加载属合法形态。
- 急加载不变量（e2e 守卫：`tests/e2e/lazy-loading.spec.ts`）：`index.html`
  急加载图含且仅含 `pkg-nop-chaos-flux-*.js` 一个引擎 chunk，不得出现
  `vendor-echarts` / `vendor-recharts` / `vendor-three` / 重实现
  `pkg-flux-async-*` / `pkg-ui-chart`。

### 5.3 UI Chart Split

- `flux-lib/ui`（`@nop-chaos/ui`）的 `components/ui/chart` -> `pkg-ui-chart`（其余仍为 `pkg-ui`）
- chart 组件只被 flux 包内 chart 实现（异步 chunk）与图表页消费，静态依赖 `recharts`；
  若并入急加载的 `pkg-ui`，`vendor-recharts` 会随之进首屏。

### 5.4 Page Families

- `src/pages/dashboard/*` -> `page-dashboard`
- `src/pages/flow-editor/*` -> `page-flow-editor`
- `src/pages/ai-workbench/*` -> `page-ai-workbench`
- `src/pages/help/*`、`src/pages/settings/*`、`src/pages/plugins/*`、`src/pages/data-management/*` -> `page-secondary`

## 6. Build Gates

`apps/main` build 当前串联以下门禁：

1. `node ../../scripts/check-main-external-runtime-deps.mjs --check`
2. `tsc --noEmit`
3. `vite build`
4. `pnpm analyze:imports`
5. `pnpm analyze:chunks`

含义：

- 关键共享运行时没有未治理的多实例分裂
- 源码依赖图合规
- chunk 图合规

之所以把这些校验串进 build，而不是只作为人工流程保留，是因为：

- 依赖治理问题如果不是门禁，就会回退成事后观察
- 构建通过的定义必须包含依赖边界正确，而不只是 bundle 成功产出

## 7. Current Analysis Scripts

### 7.1 Source Graph

- `scripts/analyze-main-package-graph.mjs`

检查：

- workspace 层级顺序
- workspace 循环依赖
- 跨包 `src/` 深层导入
- 未声明依赖却已 import

### 7.2 Chunk Graph

- `scripts/analyze-main-chunk-graph.mjs`

检查：

- chunk cycles
- `reverse-layer-import`
- `page-used-as-shared-runtime`

### 7.3 External Runtime Dependency Gate

- `scripts/check-main-external-runtime-deps.mjs`

检查：

- `react` / `react-dom` / `i18next` / `react-i18next` / `zustand` / `echarts` / `sonner` 等共享运行时是否按策略治理

## 8. Current Verified Conclusions

### 8.1 Workspace Recognition

- `flux-lib/*` 必须纳入 workspace 根识别
- 否则 `@nop-chaos/ui` 会被错误吸入高层 chunk

### 8.2 Page Leakage

- `src/components/common/*`、`src/components/plugin/*`、`src/lib/*` 若落入 `page-*`，会真实导致 `page-used-as-shared-runtime`

### 8.3 Analyzer Fidelity

- chunk 分析器必须识别压缩产物中的静态 import、dynamic import，以及必要的 preload 关系
- 否则“拆包成功”的结论不可信

### 8.4 External Runtime Singleton Rules

- `react` / `react-dom` 必须由宿主统一收口
- 对外部 `file:` / tarball 渲染器依赖，不能默认假设它们与宿主天然共享相同运行时实例

### 8.5 Flux Runtime Isolation

已验证：

- Flux 渲染引擎（外部 tarball 依赖 `@nop-chaos/flux`）为急加载单一实例，通过
  独立 chunk 与宿主运行时隔离；echarts/recharts/three 重实现只经引擎包内
  异步 chunk 触达（上游打包契约 + 宿主逐文件分组共同保证），不进宿主首屏
- 宿主共享运行时通过 host shared state split 保持单一来源；`SHARED_MODULE_NAMES`
  全量同步注册，扩展在模块求值期即可 import 任何契约名字

## 9. Scenario Optimization Guidance

当目标从“结构正确”进一步转向“场景下载更小”时，优先检查：

1. `apps/main/src/plugins/sharedModules.ts`
2. `apps/main/src/App.tsx`
3. `packages/core/src/utils/iconMap.tsx`
4. 各重量级页面能力入口（flow editor、code editor、dashboard charts）

原则：

- 先减少启动期静态全量引入
- 再做 renderer family split
- 最后才考虑更细的页面或能力子块拆分

## 10. Related Documents

- `./index.md`
- `../skills/main-bundle-dependency-governance.md`
