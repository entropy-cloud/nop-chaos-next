import { useEffect, useState } from 'react';
import { isFluxDebuggerEnabled, type FluxDebuggerKernel } from './fluxDebugger';

/**
 * R3.1（nop-entropy plan 2719）：真实页面 debugger 录制控件挂载。
 *
 * 运行时门控（`window.__FLUX_DEVTOOLS__ === true`）下加载 nop-debugger 模块
 * （/debugger/nop-flux-debugger.mjs，与 installFluxDebuggerKernel 同一工件），
 * 用其 `NopDebuggerPanel` 渲染真实录制控件（start/mark/stop/abort/export，
 * 经 gateway-controller 发 record.*，测试代码不得绕过浏览器直接发 RPC）。
 *
 * 网关 opt-in：`window.__NOP_DEBUGGER__.gateway.url` 指向 ERP devtools 网关
 * （与 flux playground 的接入语义一致）。
 *
 * 注：本挂载创建独立的 controller（含 gateway 连接）；FluxRouteRenderer 的
 * kernel 安装（无 gateway）继续服务 flux 事件 sink——两者共享同一 mjs 工件，
 * controller 数量为 2 仅在面板可见（flag 开）时存在。
 */
interface NopDebuggerFullModule {
  createNopDebugger: (options: {
    id: string;
    enabled?: boolean;
    exposeAutomationApi?: boolean;
    capturePerformance?: boolean;
    gateway?: { url: string };
  }) => FluxDebuggerKernel;
  installNopDebuggerWindowFlag?: (input: boolean | { exposeAutomationApi?: boolean }) => void;
  NopDebuggerPanel?: (props: { controller: FluxDebuggerKernel }) => React.ReactNode;
}

declare global {
  interface Window {
    __NOP_DEBUGGER__?: { gateway?: { url?: string } };
  }
}

let modulePromise: Promise<NopDebuggerFullModule | null> | null = null;

function loadModule(): Promise<NopDebuggerFullModule | null> {
  if (!modulePromise) {
    modulePromise = import(
      /* @vite-ignore */ String(new URL('/debugger/nop-flux-debugger.mjs', window.location.origin))
    )
      .then((mod) =>
        typeof mod.createNopDebugger === 'function' ? (mod as NopDebuggerFullModule) : null,
      )
      .catch(() => null);
  }
  return modulePromise;
}

export function FluxDebuggerPanelMount() {
  const [panel, setPanel] = useState<React.ReactNode>(null);

  useEffect(() => {
    if (!isFluxDebuggerEnabled()) return;
    let cancelled = false;
    void loadModule().then((mod) => {
      if (cancelled || !mod?.NopDebuggerPanel) return;
      const gatewayUrl = window.__NOP_DEBUGGER__?.gateway?.url;
      const controller = mod.createNopDebugger({
        id: 'erp-main-recording',
        enabled: true,
        exposeAutomationApi: true,
        capturePerformance: false,
        ...(gatewayUrl ? { gateway: { url: gatewayUrl } } : {}),
      });
      mod.installNopDebuggerWindowFlag?.({ exposeAutomationApi: true });
      if (!cancelled) setPanel(mod.NopDebuggerPanel({ controller }));
    });
    return () => {
      cancelled = true;
    };
  }, []);

  if (!panel) return null;
  return <div data-testid="flux-debugger-panel-mount">{panel}</div>;
}
