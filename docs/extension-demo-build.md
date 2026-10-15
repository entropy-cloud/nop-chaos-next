# Extension Demo 构建与部署 Runbook

> Status: active
> Last Reviewed: 2026-10-13
> Related: `docs/design/extension-system.md` §7.4.5、`packages/extension-dev`

## 双轨构建模型

`examples/extension-demo` 一个仓库，两种构建形态：

| 形态                           | 命令                                        | 入口                                     | 用途                                                       |
| ------------------------------ | ------------------------------------------- | ---------------------------------------- | ---------------------------------------------------------- |
| **Production（library mode）** | `pnpm build`（= `nop-extension-dev build`） | `src/index.ts`（唯一入口，非 HTML）      | 产出部署物 `dist/`，被宿主或 Java `IndexHtmlProvider` 加载 |
| **Dev / standalone preview**   | `pnpm dev`                                  | `index.html` + `src/standalone/main.tsx` | 无宿主时的本地预览（自带 UI 壳，4180 端口）                |

production 构建不产出 HTML、不包含 standalone UI 树；dev 预览不产出部署物。

## Production 产物契约（`dist/`）

```
dist/
├── extension.json          # id/name/version/entry/styleAssets/assets
├── assets/index.js         # 标准 ESM 入口（裸名 import 宿主共享模块，export default extension 对象）
├── assets/<original>       # new URL() 引用的资源原名
├── assets/<hashed>         # 同一资源的稳定哈希名（Java 预注入契约）
├── locales/... public/**   # 原样拷贝
```

- 共享模块（`SHARED_MODULE_NAMES`，见 `packages/shared/src/plugins/sharedModuleNames.ts`）全部保持裸名 import，运行期经宿主 import map（`dist/nop-shared/` facade）解析到宿主单一实例——bundle 里不得出现 React 等宿主运行时的拷贝。
- `extension.json.styleAssets` 收 CSS、`assets` 收其余资源；构建回归测试（`examples/extension-demo/src/build.test.ts`）断言 schema 与文件存在。

## 与 Java 后端部署对齐

1. 构建后把 `dist/` 整目录拷贝到 `nop-web-site` 的 `extensions/example-extension-demo/`。
2. Java `IndexHtmlProvider` 按 `extension.json` 渲染 `<link>`（styleAssets）与
   `<script type="module" data-nop-extension data-nop-extension-id="example-extension-demo" src="/extensions/example-extension-demo/assets/index.js">`（entry）。
3. 宿主 bootstrap 的 DOM 扫描识别 `data-nop-extension` 标记 → 注入 source → `bootstrapExtensions()` 完成 languages/themes/builtinPages 注册。

## 本地联调（无 Java）

- **built host + 注入**：`scripts/e2e-extension-dev-servers.sh`（e2e `extension-dev-tooling.spec.ts` 走的即此链路：host preview 4175 ← dev-in-host proxy 4176 ← CORS 静态服务 4180）。
- **host 源码直连 demo dist**：`apps/main` 的 `pnpm dev` + `VITE_DEMO_EXTENSION_ALIAS_PATH`（见 README 快速开始）。
