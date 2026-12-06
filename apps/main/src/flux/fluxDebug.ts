/**
 * Flux 运行时调试诊断记录器。
 *
 * 通过运行时开关 `window.__FLUX_DEBUG__ = true`（或构建期 VITE_FLUX_DEBUG=true）开启。
 * 开启后，flux env 的所有重要动作（ajax 请求/响应、monitor 错误、notify 消息）
 * 都会追加到 `window.__fluxDebug`（环形缓冲，最多 200 条），
 * e2e 测试可通过 e2e-shared 的 `dumpFluxDebug(page)` 读取。
 * 编译期 schema 诊断（phase: 'diagnostic'）不受开关限制、始终入缓冲（见 recordFluxDiagnostic）。
 *
 * 设计目标：不修改 nop-chaos-flux 代码，复用其内置 monitor/notify/fetcher 钩子，
 * 为 e2e 提供一个持久化、可开关的调试诊断机制，避免每次调试临时插入代码。
 */

import { notifyFluxDebugSinks } from './fluxDebugSink';

export interface FluxDebugEntry {
  /**
   * request: ajax 请求发出前；response: 请求完成后；error: monitor 错误；notify: toast 消息；
   * diagnostic: flux 编译期 schema 诊断（属性契约/动作形状/source 绑定等，见 SchemaDiagnostic）
   */
  phase: 'request' | 'response' | 'error' | 'notify' | 'diagnostic';
  ts: number;
  url?: string;
  method?: string;
  /** request 的请求体（截断保护由消费方处理） */
  data?: unknown;
  /** response 的 ok 标记 */
  ok?: boolean;
  /** response 的 RPC status（非 HTTP status） */
  status?: number;
  /** error 详情 */
  error?: string;
  /** notify 级别 */
  level?: string;
  /** notify 消息 */
  message?: string;
  /** response 的数据摘要 */
  dataPreview?: string;
  /** diagnostic 的编码（SchemaDiagnosticCode） */
  code?: string;
  /** diagnostic 的严重级别：error | warning | info */
  severity?: string;
  /** diagnostic 的来源：core | renderer | namespace | host-contract */
  source?: string;
  /** diagnostic 的 schema 路径 */
  path?: string;
}

const MAX_ENTRIES = 200;

declare global {
  interface Window {
    __FLUX_DEBUG__?: boolean;
    __fluxDebug?: FluxDebugEntry[];
  }
}

export function isFluxDebugEnabled(): boolean {
  if (typeof window === 'undefined') {
    return false;
  }
  return window.__FLUX_DEBUG__ === true || import.meta.env.VITE_FLUX_DEBUG === 'true';
}

const STRICT_VALIDATION_KEY = '__FLUX_STRICT_VALIDATION__';

/**
 * flux 严格校验的运行时请求开关：全局 `__FLUX_STRICT_VALIDATION__ = true`（e2e addInitScript）、
 * localStorage 同名键，或 URL `?strictValidation=true`（与 flux 自身约定一致）。
 * 编译期 schema diagnostic 只在严格校验下经 reportSchemaDiagnostics 上报，宿主以前对
 * FluxSchemaRenderer 固定传 `strictValidation=false`，会把这些开关全部屏蔽。
 */
export function isFluxStrictValidationRequested(): boolean {
  if (typeof window === 'undefined') {
    return false;
  }
  if ((window as unknown as Record<string, unknown>)[STRICT_VALIDATION_KEY] === true) {
    return true;
  }
  try {
    if (window.localStorage.getItem(STRICT_VALIDATION_KEY) === 'true') {
      return true;
    }
  } catch {
    // localStorage 不可用时忽略
  }
  try {
    return new URLSearchParams(window.location.search).get('strictValidation') === 'true';
  } catch {
    return false;
  }
}

function pushFluxDebug(entry: Omit<FluxDebugEntry, 'ts'>): void {
  const full = { ...entry, ts: Date.now() };
  const list = window.__fluxDebug ?? (window.__fluxDebug = []);
  list.push(full);
  if (list.length > MAX_ENTRIES) {
    list.splice(0, list.length - MAX_ENTRIES);
  }
  // Optional consumers (e.g. nop-debugger bridge). Preserves __fluxDebug; no-op when no sink registered.
  notifyFluxDebugSinks(full);
}

export function recordFluxDebug(entry: Omit<FluxDebugEntry, 'ts'>): void {
  if (!isFluxDebugEnabled()) {
    return;
  }
  pushFluxDebug(entry);
}

/**
 * 编译期 schema 诊断不受 `__FLUX_DEBUG__` 开关限制、始终入缓冲：诊断只在页面编译时产生
 * （每页一次、条数极少），而「零 renderer 级 diagnostic」是页面验收门禁，必须在未开调试
 * 开关的打包壳（/mobile/）下也能读到。
 */
export function recordFluxDiagnostic(entry: Omit<FluxDebugEntry, 'ts' | 'phase'>): void {
  if (typeof window === 'undefined') {
    return;
  }
  pushFluxDebug({ ...entry, phase: 'diagnostic' });
}

export function resetFluxDebug(): void {
  if (typeof window !== 'undefined') {
    window.__fluxDebug = [];
  }
}
