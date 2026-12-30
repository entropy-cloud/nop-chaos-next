/**
 * nop-debugger kernel integration (host-owned), runtime-gated.
 *
 * Packaging vs enablement are orthogonal:
 *  - `@nop-chaos/nop-debugger` is packaged into `apps/main/dist/debugger` and a
 *    standalone `nop-flux-debugger.mjs` is produced by `scripts/pack-flux-extras.mjs`
 *    (always present; shipped to nop-entropy `nop-flux-debugger`). This host app
 *    does NOT need a build-time `@nop-chaos/nop-debugger` dependency.
 *  - The kernel is only created/exposed when `isFluxDebuggerEnabled()` is true.
 *
 * NOTE: exposing `window.__NOP_DEBUGGER_API__` is NOT the same as proving
 * `ft.kernel.attached`. The flux-test `ft` driver also needs the flux renderer
 * to emit events into the controller (`controller.plugin` / `decorateEnv` and,
 * for upstream flux's own `__FLUX_DEVTOOLS__` wiring, a flux build that enables
 * it). See docs/analysis/...flux-cli-e2e-migration-assessment.md.
 */

const FLAG_KEY = '__FLUX_DEVTOOLS__';
const DEFAULT_ARTIFACT_URL = '/debugger/nop-flux-debugger.mjs';

export interface FluxDebuggerKernel {
  id: string;
  readonly automation?: unknown;
  plugin?: unknown;
  decorateEnv?: (env: unknown) => unknown;
  onActionError?: (error: unknown, ctx?: unknown) => void;
  setRuntime?: (runtime: unknown) => void;
  setComponentRegistry?: (registry: unknown) => void;
  setActionScope?: (scope: unknown) => void;
  onDispatched?: (action: unknown, ctx?: unknown) => void;
  queryEvents?: (query?: unknown) => unknown[];
  getLatestFailedRequest?: () => unknown;
  getLatestFailedAction?: () => unknown;
  getLatestError?: () => unknown;
  getRecentFailures?: (options?: unknown) => unknown[];
  getNodeDiagnostics?: (options: unknown) => unknown;
  createDiagnosticReport?: (options?: unknown) => unknown;
}

export interface NopDebuggerModule {
  createNopDebugger: (options: {
    id: string;
    enabled?: boolean;
    exposeAutomationApi?: boolean;
    capturePerformance?: boolean;
  }) => FluxDebuggerKernel;
  installNopDebuggerWindowFlag?: (input: boolean | { exposeAutomationApi?: boolean }) => void;
}

export interface FluxDebuggerOptions {
  id?: string;
  artifactUrl?: string;
  /** Override module loading (tests / custom vendoring). */
  loader?: () => Promise<NopDebuggerModule>;
}

export function isFluxDebuggerEnabled(): boolean {
  if (typeof window === 'undefined') return false;
  const w = window as unknown as Record<string, unknown>;
  if (w[FLAG_KEY] === true) return true;
  // R3.1（nop-entropy plan 2719）：localStorage 变体——runner 的 ft.evaluate 可能运行在
  // isolated world（共享 DOM/storage、不共享 JS 全局），window flag 对应用上下文不可见；
  // localStorage 跨 world 共享，供 E2E 以持久形式置位。
  try {
    if (window.localStorage.getItem(FLAG_KEY) === 'true') return true;
  } catch {
    // storage 不可访问时仅按 window flag 判定
  }
  return false;
}

/**
 * Create + expose the nop-debugger kernel (runtime-gated), register a
 * `__fluxDebug` → kernel sink, and return the controller (or null when disabled).
 * The `controller.plugin` / `decorateEnv` / `onActionError` must still be wired
 * into `<FluxSchemaRenderer plugins=... env=... onActionError=...>` by the host.
 */
export async function installFluxDebuggerKernel(
  options: FluxDebuggerOptions = {},
): Promise<FluxDebuggerKernel | null> {
  if (!isFluxDebuggerEnabled()) return null;

  const mod = options.loader
    ? await options.loader()
    : ((await import(
        /* @vite-ignore */ options.artifactUrl ?? DEFAULT_ARTIFACT_URL
      )) as NopDebuggerModule);

  if (typeof mod.createNopDebugger !== 'function') return null;

  const controller = mod.createNopDebugger({
    id: options.id ?? 'nop-chaos-next',
    enabled: true,
    exposeAutomationApi: true,
    capturePerformance: false,
  });

  // `exposeAutomationApi: true` registers __NOP_DEBUGGER_API__; call explicitly when available.
  mod.installNopDebuggerWindowFlag?.({ exposeAutomationApi: true });

  // NOTE: __fluxDebug is preserved (fluxDebugSink registry is available for consumers);
  // __NOP_DEBUGGER_API__ is populated by the controller, not by __fluxDebug. Wiring
  // controller.plugin/decorateEnv/onActionError into <FluxSchemaRenderer> is required
  // before `ft.kernel.attached` can be proven. __fluxDebug → kernel event forwarding
  // depends on a nop-debugger API not assumed here.

  return controller;
}
