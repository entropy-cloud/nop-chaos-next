# Mobile Flux 页面契约速查（nop-app-mall mobile 迁移基线）

> Established: 2026-10-30（F1 渲染契约基线，browser live 验证）
> Source: flux 渲染器源码 + `flux-bundle/src/__tests__/mall-home-render.test.tsx`、`mall-ds-ajax.test.tsx` 确定性复现 + `?profile=mobile` dev 实测
> 适用：`app-mall-web/src/main/resources/_vfs/app/mall/mobile/*.flux.yaml` 全部页面

## 节点契约

| 节点              | 契约                                                                                                                                                                                                                                                                                                                                                                                                              | 常见错误                                |
| ----------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | --------------------------------------- |
| `button`          | 文案字段是 **`label`**（不是 text）                                                                                                                                                                                                                                                                                                                                                                               | `text` 被静默忽略 → 空按钮              |
| `flex`            | `wrap` 是 **boolean**（不是 `'wrap'` 字符串）；`direction/align/justify/gap/className`                                                                                                                                                                                                                                                                                                                            | 字符串 `'wrap'` 无效                    |
| `flex`            | **`onClick`** 原生支持（ActionSchema                                                                                                                                                                                                                                                                                                                                                                              | ActionSchema[]），可做可点卡片          | 不需要包一层 button |
| `loop`            | `items:` 数据源数组；子节点作用域 **`$slot.item`**                                                                                                                                                                                                                                                                                                                                                                | 误用 `item.` / `$item`                  |
| `text`            | `text:` 支持 `${}` 表达式；字符串拼接写法 `'''¥'' + ${x}'`（YAML 单引号转义）                                                                                                                                                                                                                                                                                                                                     |                                         |
| `image`           | `src`/`alt`                                                                                                                                                                                                                                                                                                                                                                                                       |                                         |
| `countdown`       | mobile 渲染器；时长模式 `time:`（ms number），或 `targetTime:`；`format: HH:mm:ss`                                                                                                                                                                                                                                                                                                                                |                                         |
| `pull-refresh`    | `onRefresh` 动作数组；子节点 `body`                                                                                                                                                                                                                                                                                                                                                                               |                                         |
| `data-source`     | `action: ajax` + `args: {url, method, data}`；**响应 `data` 直接以 `name` 发布到页面 scope**（无需 resultMapping）：PageBean 接口消费 `${ds_x?.items}`，对象接口消费 `${ds_x?.field}`；`initialData` + `silent: true` 失败静默降级。**2026-11-01 勘误（V5 MySQL 实证 + flux-bundle vitest 探针）**：旧写法 `resultMapping.data: ${payload?.data?.items}` + 消费 `${ds_x?.data}` 在 scope 中不可见，页面已全量迁移 | 加 resultMapping / 消费 `${ds_x?.data}` |
| `infinite-scroll` | 受控：`hasMore/loading/error` + `onLoadMore`（host 作用域供值）                                                                                                                                                                                                                                                                                                                                                   |                                         |

## 请求契约（/r/ 直发）

- 请求体 = `args.data` 原样直传（信封剥离只删 crud 运行时残留键：`pagination/sort/filters/selection`；**`page`/`pageSize` 是 mall 业务必填参数，不会被剥**——仅当 payload 同时携带 crud 信封键时 `page/perPage` 才视为残留剥离）。
- mall API 约定：`page`/`pageSize` 走 ApiRequest 顶层字段，`{page:1,pageSize:10}` 直接放 `data`。
- `LitemallAd__findPage` 等标准 CRUD findPage 的参数是 `query`（QueryBean），不接受顶层 `pageSize`；mobile 消费面请用 `listActiveAds`/`frontList`/`frontListByFlags` 等前台方法。
- 宿主 `api.params`（autoPagination 占位）中的 undefined/null 值不会覆盖 `data` 实参（nopRpcRequest 合并时过滤）。

## H2 后端债（不阻塞页面迁移）

- `LitemallGoods__frontList*` / `LitemallAd__*` 分页 SQL 在 H2 下报 `bad-sql-grammar`（`from LITEMALL_GOODS as o ... LIMIT ?`，sqlState 42S22），生产 MySQL 无此问题。页面以 `initialData: [] + silent: true` 降级渲染；分类/专题/品牌/关键词接口 H2 可用（空库返回空集）。

## 诊断工具

- dev：`MALL_BACKEND_ORIGIN=http://localhost:8081 VITE_FLUX_DEBUG=true vite --port 4199`，页面侧读 `window.__fluxDebug`（request/response/error/notify 环形缓冲）。
- **编译期 schema 诊断（2026-11-01 V0）**：属性契约/动作形状/source 绑定错误（`button.text`、`flex.wrap:'wrap'` 之类）由 flux-compiler 在编译期报 diagnostic，**只在严格校验下**经宿主 `reportSchemaDiagnostics` 写入 `window.__fluxDebug`（`phase: 'diagnostic'`，含 code/severity/source/path，不受 `__FLUX_DEBUG__` 开关限制）并同时 console.error/warn。开启严格校验：URL `?strictValidation=true`（放 hash 前，如 `/?profile=mobile&strictValidation=true#/home`）、`localStorage.__FLUX_STRICT_VALIDATION__='true'` 或 e2e `enableFluxStrictValidation(page)`——注意严格模式下 error 级诊断会让整页 `Schema compilation failed` 不渲染——页面验收门禁 = 严格下零诊断（e2e 用 `assertNoFluxSchemaDiagnostics(page)`）。
- 确定性复现：flux 仓 `packages/flux-bundle/src/__tests__/mall-home-render.test.tsx`（节点形态）+ `mall-ds-ajax.test.tsx`（data-source 请求体）。
- 后端 schema 核对：`POST /r/PageProvider__getPage {"path":"/app/mall/mobile/home.flux.yaml"}`（参数名是 **path**，不是 schemaPath）。

## 历史教训（F1 排障结论）

1. 「嵌套 flex+className / loop / button 不渲染」的根因不是渲染器回归，而是三件事叠加：旧 bundle 未随 flux 源码重打（echarts optional-peer chunk 在宿主缺 echarts 依赖时 dev 解析 500 → 整页 500）、菜单 schemaPath 指向 bisect 残留 `test.flux.yaml`（button 用了错误契约 `text`）、以及 `button.label`/`flex.wrap` 契约错误。修复 = 重打 tgz + `pnpm sync:flux:src`（注意：sync 会 wipe `flux-lib/ui`，之后必须 `rm -rf node_modules && pnpm install` 再 build，否则 pnpm "Already up to date" 不会恢复被删的 node_modules）+ 契约修正 + 宿主加 `echarts` 依赖。
2. mall 后端进程必须从**仓库根目录**启动：`_dump/` VFS 覆盖层按 cwd 解析，且启动/构建时会从 classpath 重新生成（会覆盖手工修补）。
3. `.m2` 里的 nop-entropy SNAPSHOT 可能被其它 checkout 的构建覆盖（本例 nop-web 10:09 被无 fix 版本覆盖）→ app-mall-app 打包前先核实依赖 jar 内容；单模块 `-pl app-mall-app package` 拉的是 .m2 里的上游 jar，改了 app-mall-web 资源后必须先 `install`。

## F2 追加契约（2026-10-30）

- **YAML 表达式引号**：表达式含 `: `（三元、对象字面量、`'字符串' +` 拼接）时必须整体单引号包裹，内部单引号 doubled（`''`）。裸 `${a ? 'x' : 'y'}` 会让 snakeyaml 报 mapping-values 错（PageProvider 只给 page-load-fail 无 cause——用 mall 仓 `LoadGoodsDetailPageTest` 本地拿真实解析错误）。
- **单 `${}` 单段求值**：`'''¥'' + ${x}'` 是 YAML 字面量拼接（不求值）；求值写法 `'${''¥'' + x}'`。纯展示价签直接拆两个 text 节点更稳。
- **QueryBean filter**：对象形态 `{$type: eq, name: goodsId, value: ${id}}`；数组简写 `eq:[k,v]` 在当前后端版本报 `nop.err.core.filter.op-is-null`。
- **xlang 表达式**：无 `Boolean` 构造器引用（`.filter(Boolean)` 报错）；字符串方法 `.split(',')` 可用。
- **页面作用域**：page `data:` 初始化作用域变量；`setValue` 动作参数是 `path` + `value`（不是 name）；`when:` 做条件渲染（SKU 面板等抽屉用 CSS fixed + when 控制即可，floating-panel 无受控 open prop）。
- **hash 路由参数**：壳 FluxRouteRenderer 把 `#/goods-detail?id=x` 的 query 注入页面作用域，页面用 `${id}` 消费。**2026-11-01 修复**：壳启用 React Compiler 后，组件内读 `window.location.hash`（非响应式全局）的 `useMemo` 被编译器跨路由错误复用——`data` 种子（routeParams）恒为旧值/undefined，所有消费 `${id}` 的 flux 页自 F2 起恒空态（H2 空数据掩盖，V6 真实数据暴露）。修复 = 组件 `'use no memo'` 指令 + memo 依赖挂 routerLocation（HashRouter 下 `routerLocation.hash` 恒为空，实际参数仍读 window.location.hash；传 routerLocation.hash 的纯响应式重构反而失效）。壳内消费 hash query 的组件须警惕同类编译优化问题。
