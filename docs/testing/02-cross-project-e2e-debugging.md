# 跨项目 E2E 调试指南

> 调试 nop-entropy-e2e、nop-app-erp 等下游项目 E2E 测试时的必读手册。
>
> **🚨 2026-10-11 契约变化（下游必读）**：nop-chaos-next 已收敛为 **flux 单渲染引擎**（历史双引擎实现见归档分支，checkpoint `0624db4`）：
>
> - 前端只渲染 flux schema；历史引擎的页面类型不再是合法菜单模型，后端下发旧渲染组件的菜单会落入 builtin 兜底 → 渲染 ServerErrorPage。
> - `packages/e2e-shared` 只保留 `FluxAdapter`；`E2E_ENGINE` 环境变量失效（引擎恒为 flux），`createEngine()` 恒返回 `FluxAdapter`。
> - **下游影响**：下游 E2E 中依赖旧引擎适配器与旧 DOM 选择器的用例、以旧渲染模式为前提的页面断言，对本仓库前端（4173）不再可用，必须切换为 flux 引擎 + 后端 `-Dnop.web.render-mode=flux`。该迁移属于下游项目自身 scope。
>
> **⚠️ 边界说明：本手册只覆盖跨项目链路（端口/proxy/前后端启动/引擎切换）。下游项目自身的 E2E 调试知识（Nop RPC 错误处理、SiteMapApi `children:null` 崩溃、`waitForMenuLoaded` 选择器、`page.content()` 调试法等）在下游项目自己的 AI 必读文档中，调试前必须一并通读：**
>
> - **nop-entropy**（调试 nop-entropy-e2e 必读）：
>   - `../nop-entropy/docs-for-ai/00-required-reading-e2e-testing.md` — E2E 必读索引（nop-entropy 自己声明 agent 必须逐个打开通读）
>   - `../nop-entropy/docs-for-ai/02-core-guides/e2e-testing-troubleshooting.md` — 排障指南（含 Nop RPC 总是 HTTP 200、`.catch(() => {})` 吞不掉业务错误、RPC 创建资源在 CRUD 表不可见等关键陷阱）
>   - `../nop-entropy/docs-for-ai/02-core-guides/e2e-testing.md` — E2E 测试模式（Playwright 模式、RPC 调用、字段名映射）
>
> 配套文档：`docs/testing/01-e2e-developer-guide.md`（本仓库 E2E 总指南）、`docs/design/e2e-frontend-mode.md`（前端模式设计）。

## ⚠️ 核心规则（先读这一段）

**调试下游项目 E2E 时，测试必须访问 nop-chaos-next 前端端口（4173），由 nop-chaos-next 的 Vite proxy 把 API 请求转发到 Java 后端（8080）。绝对不能把测试直接指向后端端口（8080）。**

| ❌ 错误做法                          | ✅ 正确做法                          |
| ------------------------------------ | ------------------------------------ |
| `BASE_URL=http://localhost:8080`     | `BASE_URL=http://localhost:4173`     |
| `E2E_BASE_URL=http://localhost:8080` | `E2E_BASE_URL=http://localhost:4173` |
| 让测试访问后端内置前端               | 让测试访问 nop-chaos-next dev server |

**原因**：

1. **后端内置前端可能是旧的**：Quarkus JAR 里打包的静态资源是上次 `mvn install` 时的快照，不一定与当前 nop-chaos-next 源码同步。
2. **Vite proxy 才是稳定的 API 路由**：`/r`、`/graphql`、`/p/`、`/f/`、`/q/` 在 nop-chaos-next 的 `vite.config.ts` 里配置了 proxy 到 `http://localhost:8080`，这是唯一受控的 API 转发路径。
3. **dev server 才能反映当前源码**：本地调试的目的是验证当前 nop-chaos-next 源码与后端的协同，必须用 Vite dev server（HMR + 最新代码）。
4. **后端直连会绕过 proxy**：直接访问 `localhost:8080` 时，前端发起的相对路径 API 请求会被后端的静态资源处理器接管，行为不可预期。

---

## 1. 架构总览

```
┌──────────────────────────────────────────────────────────────────┐
│                      正确的调试架构                                │
│                                                                  │
│   Playwright Test                                                │
│        │                                                         │
│        │  page.goto('http://localhost:4173/...')                 │
│        ▼                                                         │
│   ┌─────────────────────────────────────┐                       │
│   │  nop-chaos-next Vite dev server      │                       │
│   │  http://localhost:4173               │                       │
│   │                                       │                       │
│   │  - 静态资源（React 前端，最新源码）   │                       │
│   │  - proxy /r       ─────┐             │                       │
│   │  proxy /graphql  ─────┤             │                       │
│   │  proxy /p/       ─────┤             │                       │
│   │  proxy /f/       ─────┤             │                       │
│   │  proxy /q/       ─────┤             │                       │
│   └──────────────────────┼─────────────┘                       │
│                          │                                       │
│                          │  转发到 http://localhost:8080         │
│                          ▼                                       │
│   ┌─────────────────────────────────────┐                       │
│   │  Java / Quarkus 后端                  │                       │
│   │  http://localhost:8080               │                       │
│   │                                       │                       │
│   │  - /r/*    REST API                  │                       │
│   │  - /graphql  GraphQL endpoint        │                       │
│   │  - /p/*     页面元数据               │                       │
│   │  - /f/*     表单元数据               │                       │
│   │  - /q/*     查询元数据               │                       │
│   └─────────────────────────────────────┘                       │
└──────────────────────────────────────────────────────────────────┘
```

### 端口约定

| 服务                        | 默认端口           | 环境变量        | 启动方式                         |
| --------------------------- | ------------------ | --------------- | -------------------------------- |
| Java 后端                   | 8080               | `PORT`          | `mvn quarkus:dev` 或 `java -jar` |
| nop-chaos-next Vite dev     | 4173               | `FRONTEND_PORT` | `pnpm dev` 或 `pnpm preview`     |
| nop-chaos-next Vite preview | 4173（strictPort） | —               | `pnpm preview`                   |

### nop-chaos-next Vite proxy 配置

源文件：`apps/main/vite.config.ts:88-109`

```ts
proxy: {
  '/r':       { target: 'http://localhost:8080', changeOrigin: true },
  '/graphql': { target: 'http://localhost:8080', changeOrigin: true },
  '^/p/':     { target: 'http://localhost:8080', changeOrigin: true },
  '^/f/':     { target: 'http://localhost:8080', changeOrigin: true },
  '^/q/':     { target: 'http://localhost:8080', changeOrigin: true },
},
```

**关键**：如果后端端口不是 8080，必须同步修改这里的 `target`，否则 proxy 转发会失败。

---

## 2. 调试步骤：nop-entropy-e2e

### 前置假设

- 三个项目是兄弟目录：`../nop-chaos-next/`、`../nop-entropy/`、`../nop-app-erp/`
- Java 和 Maven 已安装
- nop-chaos-next 已执行过 `pnpm install && pnpm build`

### 方式 A：全自动（推荐）

`FRONTEND_DEV_MODE=true` 时，下游项目的 `playwright.config.ts` 会自动启动两个 webServer：Java 后端 + nop-chaos-next Vite dev server。

```bash
# 在 nop-entropy-e2e 仓库根目录
cd ../nop-entropy/nop-entropy-e2e

# 调试 auth 模块（自动启动 nop-auth 后端 + nop-chaos-next 前端）
FRONTEND_DEV_MODE=true pnpm --filter nop-auth-e2e test

# 调试 code 模块
FRONTEND_DEV_MODE=true pnpm --filter nop-code-e2e test

# 调试 job 模块
FRONTEND_DEV_MODE=true pnpm --filter nop-job-e2e test

# 有头模式调试单个 spec
FRONTEND_DEV_MODE=true pnpm --filter nop-auth-e2e exec playwright test tests/auth-user.spec.ts --headed

# 只跑某个测试名
FRONTEND_DEV_MODE=true pnpm --filter nop-auth-e2e exec playwright test -g "创建新用户" --headed
```

**底层逻辑**（以 `nop-auth-e2e/playwright.config.ts` 为例）：

```ts
const frontendDevMode = process.env.FRONTEND_DEV_MODE === 'true';
const frontendPort = parseInt(process.env.FRONTEND_PORT || '4173', 10);
const nopChaosNextDir = process.env.NOP_CHAOS_NEXT_DIR || '../../../nop-chaos-next';

const baseURL =
  explicitBaseUrl ??
  (frontendDevMode
    ? `http://localhost:${frontendPort}` // → 4173 ✅
    : `http://localhost:${backendPort}`); // → 8080（仅 CI 用）

// webServer 启动两个进程：
// 1. mvn quarkus:dev -Dquarkus.http.port=8080（后端，总是启动）
// 2. pnpm --filter @nop-chaos/main exec vite dev --port 4173（仅 FRONTEND_DEV_MODE=true 时）
```

### 方式 B：预编译 JAR（推荐，后端代码频繁变动时）

当 nop-entropy 代码正在被频繁修改（例如其他 Agent 在并行开发）时，`mvn quarkus:dev` 的 live reload 会导致 classpath 不一致和 `ClassNotFoundException` 崩溃。使用预编译的 JAR 完全避开此问题。

**步骤**：

```bash
# ── 1. 编译 fast-jar（如果 target/quarkus-app 不存在或已过期） ──
cd ../nop-entropy
mvn clean package -DskipTests -pl nop-auth/nop-auth-app -am -q

# ── 2. 复制到临时目录（隔离源码目录的文件变动） ──
rm -rf /tmp/nop-auth-backend
mkdir -p /tmp/nop-auth-backend
cp -R nop-auth/nop-auth-app/target/quarkus-app/* /tmp/nop-auth-backend/

# ── 3. 用 dev profile 启动（H2 内存库，自动建表） ──
java -Dquarkus.profile=dev -jar /tmp/nop-auth-backend/quarkus-run.jar \
  -Dquarkus.http.port=8080

# ── 4. 启动前端（另一个 Terminal） ──
cd ../nop-chaos-next && pnpm dev

# ── 5. 跑测试（第三个 Terminal） ──
cd ../nop-entropy/nop-entropy-e2e/packages/nop-auth-e2e
SKIP_WEBSERVER=true BASE_URL=http://localhost:4173 npx playwright test
```

**关键点**：

- **必须用 `-Dquarkus.profile=dev`**：默认 profile 连 MySQL（需要外部数据库且 schema 可能不同步），dev profile 用 H2 内存库（每次启动自动建表，schema 始终最新）
- **复制到 `/tmp/` 是关键**：从源码目录直接运行 JAR 仍可能被文件监控干扰；复制到临时目录完全隔离
- JAR 在 `target/quarkus-app/quarkus-run.jar`（Quarkus fast-jar 格式，整个 `quarkus-app/` 目录约 72MB，不能只复制 jar 文件）
- 重新编译后需要重新复制

### 方式 C：手动启动 dev server + 后端（原始方式）

适合需要分别观察后端日志、前端日志的场景。**注意：nop-entropy 代码频繁变动时 dev 模式不稳定。**

```bash
# ── Terminal 1: 启动 Java 后端（保持运行） ──
cd ../nop-entropy/nop-auth/nop-auth-app
mvn quarkus:dev -Dquarkus.http.port=8080 -Dquarkus.profile=dev
# 等待 "Quarkus enhancements completed" 或 curl http://localhost:8080 返回 200

# ── Terminal 2: 启动 nop-chaos-next 前端（保持运行） ──
cd ../nop-chaos-next
pnpm dev
# 等待 "Local: http://localhost:4173/"

# ── Terminal 3: 跑测试（不自动启动 server） ──
cd ../nop-entropy/nop-entropy-e2e/packages/nop-auth-e2e

# 关键：SKIP_WEBSERVER=true 跳过自动启动，BASE_URL 指向 4173
SKIP_WEBSERVER=true BASE_URL=http://localhost:4173 npx playwright test --reporter=list

# 调试单个 spec
SKIP_WEBSERVER=true BASE_URL=http://localhost:4173 npx playwright test tests/auth-user.spec.ts --headed

# 加 Playwright Inspector
SKIP_WEBSERVER=true BASE_URL=http://localhost:4173 npx playwright test tests/auth-user.spec.ts --debug
```

### 方式 C：preview 模式（验证构建产物）

适合验证 `pnpm build` 后的产物能否正常工作。

```bash
# Terminal 1: 后端
cd ../nop-entropy/nop-auth/nop-auth-app && mvn quarkus:dev

# Terminal 2: 前端 preview（用 build 产物，端口 4173）
cd ../nop-chaos-next && pnpm build && pnpm preview

# Terminal 3: 测试
cd ../nop-entropy/nop-entropy-e2e/packages/nop-auth-e2e
SKIP_WEBSERVER=true BASE_URL=http://localhost:4173 npx playwright test
```

---

## 2.5 Flux 引擎模式（2026-10-11 起 host 仅支持 Flux）

> 2026-10-11 起 nop-chaos-next 前端**只渲染 Flux**（flux 为唯一引擎）。历史上"测试侧 + 后端侧 双管齐下"的双侧切换收敛为**只需后端侧**：测试侧恒为 `FluxAdapter`，`E2E_ENGINE` 环境变量保留但已无效（恒为 flux）。

### 引擎分发现状

| 层                        | 现状                                                                                      | 控制方式                                                     |
| ------------------------- | ----------------------------------------------------------------------------------------- | ------------------------------------------------------------ |
| 测试侧 DOM 选择器         | 恒为 `FluxAdapter`（`[data-slot]`、`.nop-crud`）                                          | 无需 env（`E2E_ENGINE` 失效）                                |
| 后端返回的页面 schema     | 必须是 flux JSON                                                                          | JVM 参数 `-Dnop.web.render-mode=flux`（**schema 页面必需**） |
| 前端 `RouteRenderer` 分发 | `pageType: 'flux'` → `FluxRouteRenderer`；旧渲染组件菜单落 builtin 兜底 → ServerErrorPage | 由后端菜单决定                                               |

**关键事实**：后端若仍返回旧渲染模式的 schema（漏掉 `-Dnop.web.render-mode=flux`），前端不会再渲染旧 DOM——旧渲染组件菜单落入 builtin 兜底，schema 页面直接渲染 ServerErrorPage。症状是"菜单可见但页面报服务器错误"，而不是历史上的旧 DOM + 选择器超时。

**注入逻辑来源**：`packages/nop-auth-e2e/playwright.config.ts:47`：

```ts
command: `mvn quarkus:dev -Dquarkus.http.port=${backendPort} -Dquarkus.profile=dev${
  engineType === 'flux' ? ' -Dnop.web.render-mode=flux' : ''
}`,
```

即：playwright config 检测到 `E2E_ENGINE=flux` 时，**自动**在 mvn 命令后追加 `-Dnop.web.render-mode=flux`。但这个自动注入**只在方式 A（全自动 webServer）生效**；方式 B/C 的 java/mvn 命令必须**手动**加该参数。

### 各方式下的 Flux 启用方法

#### 方式 A（全自动）— 最简单

```bash
# 一条命令搞定：playwright.config.ts 自动注入后端 render-mode 参数
E2E_ENGINE=flux FRONTEND_DEV_MODE=true pnpm --filter nop-auth-e2e test

# 单个 spec + 有头
E2E_ENGINE=flux FRONTEND_DEV_MODE=true \
  pnpm --filter nop-auth-e2e exec playwright test tests/auth-user.spec.ts --headed
```

#### 方式 B（预编译 JAR）— JAR 启动命令必须手动加参数

```bash
# ── 1. 启动后端：JAR 命令显式加 -Dnop.web.render-mode=flux ──
java -Dquarkus.profile=dev -Dnop.web.render-mode=flux \
  -Dquarkus.http.port=8080 \
  -jar /tmp/nop-auth-backend/quarkus-run.jar

# ── 2. 启动前端（无需特殊参数，跟随菜单 pageType） ──
cd ../nop-chaos-next && pnpm dev

# ── 3. 跑测试：测试侧也要 E2E_ENGINE=flux ──
cd ../nop-entropy/nop-entropy-e2e/packages/nop-auth-e2e
SKIP_WEBSERVER=true BASE_URL=http://localhost:4173 E2E_ENGINE=flux \
  npx playwright test
```

#### 方式 C（手动 dev）— mvn 命令必须手动加参数

```bash
# Terminal 1: 后端加 -Dnop.web.render-mode=flux
cd ../nop-entropy/nop-auth/nop-auth-app
mvn quarkus:dev -Dquarkus.http.port=8080 -Dquarkus.profile=dev -Dnop.web.render-mode=flux

# Terminal 2: 前端（无需特殊参数）
cd ../nop-chaos-next && pnpm dev

# Terminal 3: 测试加 E2E_ENGINE=flux
cd ../nop-entropy/nop-entropy-e2e/packages/nop-auth-e2e
SKIP_WEBSERVER=true BASE_URL=http://localhost:4173 E2E_ENGINE=flux \
  npx playwright test
```

### 验证 Flux 渲染是否真的生效

跑测试前用 `dumpPageStructure` 诊断（见 §5 Step 4），通过 DOM 标记判断：

| 信号                                                                 | 含义                                                                                                           |
| -------------------------------------------------------------------- | -------------------------------------------------------------------------------------------------------------- |
| `fluxSlotCount > 0`                                                  | ✅ 页面由 Flux 渲染，可跑 FluxAdapter 测试（本仓库前端恒满足；`fluxSlotCount === 0` 说明落了 ServerErrorPage） |
| 旧引擎 DOM 类计数 > 0 且 `fluxSlotCount === 0`（对本仓库 4173 前端） | ❌ 后端没切 render-mode。检查 java/mvn 命令是否漏了 `-Dnop.web.render-mode=flux`                               |
| 两者都为 0                                                           | ❌ 页面根本没渲染（路由/登录/菜单问题）                                                                        |

也可直接在浏览器 DevTools 跑：`document.querySelectorAll('[data-slot]').length`（本仓库前端应 > 0；为 0 且页面报服务器错误即后端未切 render-mode）。

### 适用范围与限制

- **nop-entropy-e2e**：auth/code/job 三个模块的 `playwright.config.ts` 已实现 `E2E_ENGINE=flux` 注入逻辑，方式 A 可直接用。
- **nop-app-erp**：需先检查其 `playwright.config.ts` 是否有相同的 render-mode 注入；若没有，方式 A 不会自动加参数，必须用方式 B/C 手动加。
- **本仓库 nop-chaos-next（mock 模式）**：Flux 测试走 `PLAYWRIGHT_APP_MODE=flux-prototype`，与本节"真实后端 + Flux"链路不同，参见 `01-e2e-developer-guide.md` §4。
- **后端是否真正支持 Flux 渲染**：`-Dnop.web.render-mode=flux` 是 nop-entropy Quarkus 后端的开关；如果后端版本不支持该属性，或某些页面没有对应的 flux schema，即使加了参数，页面仍可能不渲染 flux DOM。验证方法同上（看 DOM 标记）。

---

## 3. 调试步骤：nop-app-erp

nop-app-erp 使用 npm（不是 pnpm），路径约定略有不同。

```bash
# 方式 A：手动启动
# Terminal 1: ERP 后端（uber-jar 方式）
cd ../nop-app-erp
java -jar target/nop-app-erp-*-runner.jar --quarkus.http.port=8011
# 或 mvn quarkus:dev

# Terminal 2: nop-chaos-next 前端（注意：ERP 后端端口是 8011，需修改 vite.config.ts 的 proxy target）
cd ../nop-chaos-next
# 编辑 apps/main/vite.config.ts 把 proxy target 从 8080 改为 8011
pnpm dev

# Terminal 3: 测试
cd ../nop-app-erp
SKIP_WEBSERVER=true BASE_URL=http://localhost:4173 npx playwright test
```

⚠️ **nop-app-erp 后端默认端口是 8011，与 nop-entropy（8080）不同。** 调试前必须确认 nop-chaos-next 的 `vite.config.ts` proxy target 与之后端端口一致。

---

## 4. 环境变量速查表

| 变量                        | 作用                                              | 推荐值（本地调试）                                   |
| --------------------------- | ------------------------------------------------- | ---------------------------------------------------- |
| `FRONTEND_DEV_MODE`         | 让下游 playwright config 自动启动 nop-chaos-next  | `true`                                               |
| `FRONTEND_PORT`             | nop-chaos-next 前端端口                           | `4173`（默认）                                       |
| `BASE_URL`                  | Playwright baseURL（优先级最高）                  | `http://localhost:4173`                              |
| `SKIP_WEBSERVER`            | 跳过 playwright.config.ts 里的 webServer 自动启动 | `true`（手动启动时）                                 |
| `PORT`                      | Java 后端端口                                     | `8080`（nop-entropy）/ `8011`（nop-app-erp）         |
| `BACKEND_TIMEOUT`           | 后端启动超时（毫秒）                              | `120000`                                             |
| `NOP_CHAOS_NEXT_DIR`        | nop-chaos-next 源码目录（相对路径）               | `../../../nop-chaos-next`                            |
| `E2E_ENGINE`                | 历史引擎选择（已失效）                            | 恒为 `flux`（host 为 flux 单引擎，env 保留仅为兼容） |
| `E2E_USER` / `E2E_PASSWORD` | 登录凭据                                          | `nop` / `123`（默认）                                |

### 优先级

```
BASE_URL (env)  >  playwright.config.ts 计算值
                  ├── FRONTEND_DEV_MODE=true  → http://localhost:4173
                  └── FRONTEND_DEV_MODE=false → http://localhost:8080
```

`BASE_URL` 一旦设置，会覆盖 `FRONTEND_DEV_MODE` 的计算逻辑。手动启动场景下应该同时设置 `BASE_URL=http://localhost:4173` 和 `SKIP_WEBSERVER=true`。

### 后端 JVM 参数（Flux 模式必需）

除上面的 env var，java/mvn 命令行还可传 JVM 系统属性（非 env var）：

| 参数                         | 作用                    | 何时需要                                                                                                                        |
| ---------------------------- | ----------------------- | ------------------------------------------------------------------------------------------------------------------------------- |
| `-Dnop.web.render-mode=flux` | 让后端返回 Flux schema  | **schema 页面必需**（host 只渲染 flux schema；漏掉时页面渲染 ServerErrorPage）；方式 A 自动注入，方式 B/C 必须手动加（见 §2.5） |
| `-Dquarkus.profile=dev`      | 用 H2 内存库 + 自动建表 | 本地调试总是需要（见 §2 方式 B/C）                                                                                              |

> ⚠️ 漏掉 `-Dnop.web.render-mode=flux` 是 Flux 模式调试最常见的失败原因：页面没有 flux schema 可渲染，直接落 ServerErrorPage。

---

## 5. 验证调试环境是否正确

跑测试前，先确认三件事：

### Step 1：后端 API 可达

```bash
curl -s -o /dev/null -w "Backend: HTTP %{http_code}\n" http://localhost:8080/r/login__get
# 期望：HTTP 405 或 401（接口存在，未授权）
# 若 HTTP 000：后端没启动
```

### Step 2：前端 dev server 可达

```bash
curl -s -o /dev/null -w "Frontend: HTTP %{http_code}\n" http://localhost:4173/
# 期望：HTTP 200
# 若 HTTP 000：Vite dev server 没启动
```

### Step 3：proxy 转发正常

```bash
curl -s -o /dev/null -w "Proxy: HTTP %{http_code}\n" http://localhost:4173/r/login__get
# 期望：HTTP 405 或 401（请求通过 proxy 到达后端）
# 若 HTTP 404 或 500：proxy 配置有问题，检查 vite.config.ts 的 target 端口
```

**只有这三步都通过，才能开始跑 e2e 测试。**

### Step 4（推荐）：运行 e2e-shared 诊断工具

`@nop-chaos/e2e-shared` 提供了一套 engine-agnostic 的诊断函数，可以直接在 Playwright spec 中调用，快速定位环境/auth/proxy/RPC/页面结构问题。

**可用函数**（全部从 `@nop-chaos/e2e-shared` 导出）：

| 函数                                 | 用途                                                                              |
| ------------------------------------ | --------------------------------------------------------------------------------- |
| `dumpEnv(page)`                      | 读取 Vite 模式（dev/prod）和已知 env vars                                         |
| `dumpAuthState(page)`                | 读取 React auth store 状态（token、user、isAuthenticated）                        |
| `probeRpc(page, endpoint, payload?)` | 从浏览器上下文调用单个 RPC，返回 status/duration/body                             |
| `probeProxy(page, path)`             | 探测 proxy 路径可达性（GET 请求）                                                 |
| `dumpMenuConfig(page)`               | 抓取菜单配置，识别来源（mock/backend/prototype）                                  |
| `dumpPageStructure(page)`            | 扫描页面语义结构（forms/tables/dialogs/buttons），用 name/aria-label/caption 标识 |
| `diagnose(page, options?)`           | 一键运行全套诊断，返回结构化 `DiagnosticReport`                                   |
| `formatReport(report)`               | 把 `DiagnosticReport` 格式化成可读文本                                            |

**典型用法**——在目标项目写一个临时诊断 spec：

```ts
import { test } from '@nop-entropy/e2e-shared'; // 或 '@nop-chaos/e2e-shared'
import { diagnose, formatReport, probeRpc } from '@nop-entropy/e2e-shared';

test('diagnose environment', async ({ page }) => {
  await page.goto('http://localhost:4173/');
  await page.waitForLoadState('networkidle');

  // 单独探测某个 RPC
  const loginProbe = await probeRpc(page, 'LoginApi__login', {
    loginType: 1,
    principalId: 'nop',
    principalSecret: '123',
  });
  console.log('Login RPC:', loginProbe.status, loginProbe.durationMs + 'ms');

  // 全量诊断报告
  const report = await diagnose(page, {
    proxyProbes: ['/r/LoginApi__get', '/graphql', '/r/SiteMapApi__getSiteMap'],
  });
  console.log(formatReport(report));
});
```

运行：`SKIP_WEBSERVER=true BASE_URL=http://localhost:4173 npx playwright test tests/diagnose.spec.ts`

**诊断报告内容**：

- **Environment**：Vite 模式、dev/prod、已知 VITE_* env vars
- **Auth**：isAuthenticated、user（username/nickname/roles）、token preview、storage keys
- **Proxy**：每条 proxy 路径的 reachable/status/duration/body preview
- **RPC**：每次 RPC 调用的 ok/status/duration/data preview/error
- **Menu**：source（mock/backend/prototype/empty）、item count、前 10 个菜单项
- **Page Structure**（可选）：URL/title/404 标记、data-slot 计数、forms（by name）、tables（by caption/aria-label）、dialogs（by title）、buttons（by aria-label/test-id）

**诊断的判断逻辑**：

| 现象                                            | 可能原因                                                             |
| ----------------------------------------------- | -------------------------------------------------------------------- |
| proxy 全部 `reachable: false`                   | Vite dev server 没启动或 proxy target 端口错误                       |
| proxy reachable 但 status=404                   | proxy path 不匹配 vite.config.ts 配置                                |
| RPC `ok: true` 但 auth `isAuthenticated: false` | 前端 axios 客户端有问题（interceptor/token 逻辑），直接 fetch 正常   |
| Menu source 是 `mock`                           | `VITE_ENABLE_MOCK=true`，前端用 mock 菜单，不会访问后端              |
| Menu source 是 `empty`                          | 登录失败或 token 没设置到 React auth store                           |
| Page Structure `has404: true`                   | 路由不存在或菜单未加载                                               |
| 旧引擎 DOM 类计数 > 0                           | 页面由旧渲染引擎渲染（仅可能出现在后端内置前端，非本仓库 4173 前端） |
| fluxSlotCount > 0                               | 页面用 Flux 引擎渲染                                                 |

---

## 5.5 调试方法论：不猜，直接查

> **核心原则：不要盲目重跑，不要猜选择器。** 任何 `locator.waitFor` 超时，第一步永远是抓取实际数据和 DOM，确认页面到底渲染了什么。
>
> **记录和清理**：所有诊断 spec 用 `_debug-*.spec.ts` 前缀，调试完立即删除，不要提交。

### Step 0: 拦截网络响应，读 error body（最重要）

**不要只看 HTTP 状态码。后端返回的 JSON body 里才有真正的错误原因。**

```ts
test('check network error bodies', async ({ page }) => {
  const errors: { url: string; status: number; body: string }[] = [];
  page.on('response', async (resp) => {
    if (resp.status() >= 400) {
      const body = await resp.text().catch(() => '(no body)');
      errors.push({
        url: resp.url().replace(/\?.*/, '').split('/').pop() || resp.url(),
        status: resp.status(),
        body: body.slice(0, 2000),
      });
    }
  });

  await login(page, { ... });
  await page.goto('#/NopAuthUser-main');
  await page.waitForTimeout(5000);

  for (const e of errors) {
    console.log(`[${e.status}] ${e.url}: ${e.body}`);
    // 示例输出: [500] NopAuthResource__findList: {"code":"nop.err.graphql.unknown-operation-arg","msg":"操作[...]没有定义参数[page]","status":-1}
  }
});
```

| 错误码                                  | 含义                                                        |
| --------------------------------------- | ----------------------------------------------------------- |
| `nop.err.graphql.unknown-operation-arg` | 请求带了后端不认识的参数（flux 分页参数名与旧渲染模式不同） |
| `nop.err.dao.sql.duplicate-key`         | 重复键冲突（通常 `ensureDefaultSite` 的重复调用）           |
| `nop.err.commons.text_template`         | scope 变量没解析到（如 `${id}` 找不到变量）                 |

### Step 1: 检查页面 schema JSON（flux 模式必做）

后端返回的页面 JSON 决定了前端渲染什么。**不要假设后端返回了正确的 schema。** 拦截 `/p/` 或 `/f/` 请求，看返回的 JSON：

```ts
test('check page schema', async ({ page }) => {
  const schemaPromise = new Promise<string>((resolve) => {
    page.on('response', async (resp) => {
      if (resp.url().includes('/p/NopAuthUser-main')) {
        resolve(await resp.text().catch(() => ''));
      }
    });
    setTimeout(() => resolve('TIMEOUT'), 10000);
  });

  await login(page, { ... });
  await page.goto('#/NopAuthUser-main');
  await page.waitForTimeout(3000);

  const schema = await schemaPromise;
  console.log('Schema (first 2000 chars):', schema.slice(0, 2000));
  // 确认 schema.type === 'page'，检查 body 中 crud/toolbar/buttons 等字段
});
```

检查清单：

| 检查项                      | 怎么看                                         | 异常含义                                                                           |
| --------------------------- | ---------------------------------------------- | ---------------------------------------------------------------------------------- |
| `schema.type`               | `schema.type` 的值                             | 应为 `"page"`；若为旧渲染模式的类型值则后端没切 render-mode                        |
| 返回值是 HTML 而非 JSON     | body 以 `<!DOCTYPE` 开头                       | 路由不对，返回了 index.html（前端 SPA fallback）                                   |
| toolbar buttons 的 onClick  | `body[0].toolbar[0].onClick`                   | action 是否配了 `openDialog`？`args.body` 里有没有 `submitAction`？                |
| operation columns           | `body[0].columns` 中 type=operation 的 buttons | 查看/编辑/删除按钮的 onClick 是什么 action？                                       |
| query fields                | `body[0].queryForm.body` 中字段的 `name`       | 搜索表单的 filter 字段名是什么格式（`filter_userName` 还是 `userName`）            |
| 是否存在 `initAction`       | form 节点下的 `initAction` 或 `loadAction`     | **flux 中表单初始化用 `initAction`，不是 `loadAction`**（旧渲染模式用 `initApi`）  |
| form submit 和 closeSurface | `submitAction > onSubmitSuccess`               | 提交成功后是否调用了 `closeSurface` + `refreshNearest`/`refreshSource`             |
| `submitScope: 'surface'`    | form 节点上是否有此字段                        | 对话框中的 form 必须标此字段，footer 按钮的 `submitForm` 才能找到它                |
| action 按钮的 `onClick`     | toolbar/operation button 节点的 `onClick`      | 操作按钮（新增/编辑/删除）是 `openDialog` 还是直接 `ajax`？删除后有 `confirm` 吗？ |

### Step 2: 检查 Flux 编译开关

```ts
const fluxFlag = await page.evaluate(() => ({
  hasNopFlux: !!(window as any).__NOP_FLUX__,
  hasDebugger: !!(window as any).__NOP_DEBUGGER__,
}));
console.log('Flux flags:', fluxFlag);
// 期望: { hasNopFlux: true }
// 若 false: flux 运行时可能未正确编译/注入，所有 flux 渲染都会异常
```

### Step 3: 检查 DOM 结构（textContent vs innerHTML）

当 `textContent` 返回空字符串时，用 `innerHTML` 看实际 DOM 结构：

```ts
const cellContent = await page.evaluate(() => {
  const cell = document.querySelector('td'); // 或更具体的选择器
  if (!cell) return 'NO CELL';
  return {
    textContent: cell.textContent,
    innerHTML: cell.innerHTML.slice(0, 500),
    childElementCount: cell.children.length,
  };
});
```

原因：textContent 返回所有后代文本节点的拼接，如果有元素是 `display:none` 或通过 React state 延迟渲染，textContent 可能为空。innerHTML 可以看到实际渲染的标签结构。

### Step 4: 验证 form submit 的 onSubmitSuccess 是否触发

当 form submit 后 CRUD 不刷新，需要确认 `onSubmitSuccess` 回调是否被调用：

在 flux 中写单元测试验证：

```ts
// 见 nop-chaos-flux 中的 surface-lifecycle-hooks 测试
// 关键是在 openDialog args 中配 onSubmitSuccess，然后验证回调被调用
```

### Step 5: 单一职责——跑一个，不跑全套

调试时**只跑一个测试函数**（`-g "测试名"` 或单独 spec 文件），**不要跑整个 spec**。失败立即用上述诊断步骤查根因，分析清楚后再决定下一步。盲目重跑全套只会把同一个超时重复 N 遍。

### 判断矩阵

| 信号                                        | 含义                                         | 下一步                                                                |
| ------------------------------------------- | -------------------------------------------- | --------------------------------------------------------------------- |
| `fluxSlots > 0` 且 `nopCrud > 0`            | Flux 渲染正常，选择器该能找到                | 检查测试代码本身（PO 选择器、等待时机）                               |
| `fluxSlots > 0` 但 `nopCrud === 0`          | Flux 渲染部分启动，CRUD 没出来               | 看 console errors（JS 错误中断了渲染链）                              |
| 旧引擎分页 DOM 计数 > 0                     | 后端没切 render-mode（仅后端内置前端会出现） | 检查后端 `-Dnop.web.render-mode=flux`（§2.5）                         |
| `__NOP_FLUX__` 为 false                     | Flux 运行时未正确编译                        | 检查 vite.config 的 `define` 和 flux tarball 是否正确安装             |
| `errBoundary > 0` 或 mainHTML 含 `Error`    | 渲染崩溃，error boundary 接管                | 看 innerHTML 找崩溃组件/信息                                          |
| console 有 `Failed to resolve module "xxx"` | 前端依赖缺失（external 包 host 没装）        | 检查 vite.config `external` 策略 + host 是否真的有该包                |
| console 有 `Calling "require" for "react"`  | flux dist 含 CJS polyfill                    | 见 `docs/bugs/26-flux-tarball-runtime-require-mismatch.md`            |
| `mainHTML` 显示登录页                       | 登录/session 失效                            | 检查 `login()` 是否真成功、token 是否设置                             |
| RPC 返回 500 + `unknown-operation-arg`      | 后端不认识请求参数                           | 检查参数名是否匹配（旧渲染模式的 `page` vs flux 的 `offset`/`limit`） |
| textContent 返回空但 innerHTML 有内容       | React 延迟渲染或 data-binding 未解析         | `waitForTimeout` 加长，或检查数据流是否通畅                           |

---

## 6. 常见错误与诊断

### 错误 1：`net::ERR_CONNECTION_REFUSED at http://127.0.0.1:4175`

**原因**：`Navigation.ts` 的 fallback 默认是 `http://127.0.0.1:4175`（旧默认端口），既不是 4173 也不是 8080。

**修复**：显式设置 `BASE_URL=http://localhost:4173`。

### 错误 2：`TimeoutError: locator.waitFor(...) Timeout 10000ms`

**可能原因**（按概率排序）：

1. **测试访问的是后端（8080）而不是前端（4173）**：后端内置前端可能是旧版本，或路由配置过期。**修复**：设置 `BASE_URL=http://localhost:4173`。
2. **页面路由不存在**：直接 goto 了错误的 hash route（如 `#/NopAuthUser` 而不是 `#/NopAuthUser-main`）。**诊断**：手动浏览器访问对应 URL，看是否 404。
3. **schema 页面渲染 ServerErrorPage**：后端漏掉 `-Dnop.web.render-mode=flux`，host 对旧渲染模式菜单落 builtin 兜底（见 §2.5）。**修复**：后端启动命令补 `-Dnop.web.render-mode=flux`。

### 错误 3：后端启动失败 `ClassNotFoundException`

**原因**：Quarkus dev 模式类路径问题。

**修复**：先在对应 app 目录执行一次完整 `mvn clean install -DskipTests`，再 `mvn quarkus:dev`。

### 错误 4：proxy 转发 502 / connection refused

**原因**：`vite.config.ts` 的 proxy target 端口与实际后端端口不一致。

**修复**：编辑 `apps/main/vite.config.ts`，把所有 `target: 'http://localhost:8080'` 改成实际后端端口（如 ERP 的 8011）。

### 错误 5：测试通过但报 console error

**原因**：可能后端返回了非 200，前端吞掉了错误。

**诊断**：设置 `E2E_ASSERT_NO_CONSOLE_ERRORS=true` 让测试失败暴露问题；或用 `--headed` 观察浏览器 Network 面板。

### 错误 6：登录成功但所有浏览器测试在 `waitForList()` 超时

**症状**：`login()` 不报错，但 `waitForList()` 在 `crudContainer` 处超时 30s。页面快照显示登录页。

**根因**：Playwright 的 `page.goto('#/NopAuthUser-main')` 解析到 **`baseURL`**（默认后端 8080），而不是当前页面 URL。`login()` 内部用绝对 URL (`http://localhost:4173`) 所以登录本身正常，但后续的 hash 导航指向了后端。

**验证方法**：

```typescript
await login(page, { username: 'nop', password: '123' });
console.log('After login:', page.url()); // → http://localhost:4173/#/... ✅
await page.goto('#/NopAuthUser-main');
console.log('After goto:', page.url()); // → http://localhost:8080/#/... ❌ 后端！
```

**修复**：必须设置 `BASE_URL=http://localhost:4173`。仅设 `FRONTEND_DEV_MODE=true` 也可以（它会让 playwright config 把 baseURL 设为 4173），但 `BASE_URL` 更直接。

### 错误 7：删除操作后实体仍在列表中（Confirm 按钮点击无效）

**症状**：`deleteRow()` 不报错，但 `assertUserNotExists()` 失败——实体未被删除。

**根因**：nop-chaos-next 的删除确认对话框使用 `position: fixed` 的自定义 alert-dialog（`data-slot="alert-dialog-content"`）。Playwright 的 locator-based click 在这类元素上可能静默失败（`offsetParent` 为 null，click 不触发事件处理器）。

**验证方法**：用 `page.evaluate()` 检查对话框 DOM 结构和按钮状态（见 [`01-e2e-developer-guide.md` §3.5 DOM 选择器参考](01-e2e-developer-guide.md)）。

**修复**：`CrudListPage.deleteRow()` 已改用 `page.evaluate()` 执行原生 DOM `element.click()`。如果自定义 PageObject 也遇到类似问题，使用相同模式：

```typescript
await page.evaluate(() => {
  const dlg = document.querySelector('[role="alertdialog"]');
  if (!dlg) return;
  for (const btn of dlg.querySelectorAll('button')) {
    if (/^(confirm|确定|确认|ok)$/i.test(btn.textContent?.trim() || '')) {
      (btn as HTMLElement).click();
      return;
    }
  }
});
```

### 错误 8：CRUD 搜索表单 filter 不生效

**症状**：搜索后返回全部数据，filter 条件未应用。

**根因**：测试代码可能点了重置按钮而非查询按钮，重置会清空 filter 条件。

**修复**：使用 flux 的查询提交控件（`[data-slot='crud-footer']` 区域）；filter 字段命名格式为 `filter_<字段名>__contains`（如 `filter_userName__contains`）。

---

## 7. 完整示例：调试 nop-auth-e2e 的"创建新用户"测试

```bash
# ── 1. 启动后端 ──
cd ../nop-entropy/nop-auth/nop-auth-app
mvn quarkus:dev -Dquarkus.http.port=8080 -Dquarkus.profile=dev
# 等待 "installed features" 出现

# ── 2. 新 Terminal：启动前端 ──
cd ../nop-chaos-next
pnpm dev
# 等待 "http://localhost:4173/"

# ── 3. 验证环境 ──
curl -s -o /dev/null -w "Backend: %{http_code}\n"  http://localhost:8080/r/login__get
curl -s -o /dev/null -w "Frontend: %{http_code}\n" http://localhost:4173/
curl -s -o /dev/null -w "Proxy: %{http_code}\n"    http://localhost:4173/r/login__get

# ── 4. 跑测试（headed + debug） ──
cd ../nop-entropy/nop-entropy-e2e/packages/nop-auth-e2e
SKIP_WEBSERVER=true \
BASE_URL=http://localhost:4173 \
npx playwright test tests/auth-user.spec.ts -g "创建新用户" --headed --debug
```

---

## 8. 与本仓库 E2E 的区别

| 维度         | nop-chaos-next（本仓库）         | 下游项目（nop-entropy-e2e 等）                                        |
| ------------ | -------------------------------- | --------------------------------------------------------------------- |
| 后端         | 不需要（Mock 模式）              | 必须启动 Java 后端                                                    |
| 前端         | Playwright 自动启动 Vite preview | 手动启动或 `FRONTEND_DEV_MODE=true`                                   |
| 默认 baseURL | `http://127.0.0.1:4175`          | 4173（dev mode）或 8080（CI mode）                                    |
| 登录方式     | `MockAuthAdapter`（MSW）         | 真实后端登录或 RPC login                                              |
| 引擎         | 恒 flux（host 单引擎）           | nop-entropy / nop-app-erp：需 `-Dnop.web.render-mode=flux`（见 §2.5） |
| PageObject   | `CrudListPage` + `FormDialog`    | 同上（共享库）+ 项目专属 PO                                           |

**核心差异**：本仓库用 Mock，下游项目必须接真实后端。下游项目调试时务必走 nop-chaos-next 前端 + Vite proxy 的链路。

---

## 9. 反模式（绝对不要这样做）

```bash
# ❌ 反模式 1：直接访问后端，绕过 Vite proxy
BASE_URL=http://localhost:8080 npx playwright test

# ❌ 反模式 2：只设置 E2E_BASE_URL（Navigation.ts 用），不设置 BASE_URL（Playwright baseURL 用）
E2E_BASE_URL=http://localhost:8080 npx playwright test

# ❌ 反模式 3：依赖 Navigation.ts 的 fallback 默认值
npx playwright test
# → 默认指向 http://127.0.0.1:4175，端口都不对

# ❌ 反模式 4：改了 vite.config.ts proxy target 后忘记还原
# → 会污染本仓库的 git 状态，且影响其他项目调试

# ❌ 反模式 5：在 CI 里用 FRONTEND_DEV_MODE=true
# → CI 应该用后端内置前端（build 时打包），FRONTEND_DEV_MODE 仅用于本地调试

# ❌ 反模式 6：不设 BASE_URL 但依赖 page.goto('#/...') 正确解析
# → login() 用绝对 URL 所以能过，但后续 hash 导航指向后端 8080
SKIP_WEBSERVER=true npx playwright test   # ← 少了 BASE_URL！

# ❌ 反模式 7：用 Playwright locator click 点击 position:fixed 的 alert-dialog 按钮
# → click 可能静默失败（不报错但事件未触发），删除操作无效
await page.locator('[role="alertdialog"] button:has-text("Confirm")').click();
# → 应改用 page.evaluate() 原生 DOM click

# ❌ 反模式 8：schema 页面测试没给后端设 -Dnop.web.render-mode=flux
# → 后端返回旧渲染模式菜单，host 落 builtin 兜底，页面渲染 ServerErrorPage
SKIP_WEBSERVER=true BASE_URL=http://localhost:4173 npx playwright test
# ← 缺后端 -Dnop.web.render-mode=flux！见 §2.5
```

---

## 10. 引用

- 本仓库 E2E 总指南：`docs/testing/01-e2e-developer-guide.md`
- 共享库设计：`docs/design/e2e-shared-infrastructure.md`
- 前端模式设计：`docs/design/e2e-frontend-mode.md`
- Vite proxy 配置：`apps/main/vite.config.ts:88-109`
- 下游 playwright 配置示例：`../nop-entropy/nop-entropy-e2e/packages/nop-auth-e2e/playwright.config.ts`
- **下游项目 E2E 必读（nop-entropy，调试前必读）**：
  - `../nop-entropy/docs-for-ai/00-required-reading-e2e-testing.md` — E2E 必读索引
  - `../nop-entropy/docs-for-ai/02-core-guides/e2e-testing.md` — E2E 测试模式
  - `../nop-entropy/docs-for-ai/02-core-guides/e2e-testing-troubleshooting.md` — E2E 排障指南
- Flux 引擎 DOM 选择器源码：`packages/e2e-shared/src/FluxAdapter.ts`
- Mission roadmap：`docs/backlog/e2e-upgrade-roadmap.md`
