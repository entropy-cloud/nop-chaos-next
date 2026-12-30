import { useEffect, useRef, useState } from 'react';
import { createRoot } from 'react-dom/client';
import { I18nextProvider } from 'react-i18next';
import i18n from '../config/i18n';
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
    gateway?: { url: string; token?: string };
  }) => FluxDebuggerKernel;
  installNopDebuggerWindowFlag?: (input: boolean | { exposeAutomationApi?: boolean }) => void;
  NopDebuggerPanel?: (props: { controller: FluxDebuggerKernel }) => React.ReactNode; // React 组件（内部用 hooks，必须以 JSX 渲染，禁止直接函数调用）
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

export function mountFluxDebuggerPanel(): void {
  const host = document.createElement('div');
  host.setAttribute('data-testid', 'flux-debugger-panel-mount');
  document.body.appendChild(host);
  // R3.1 调试（plan 2719）：捕获面板首帧渲染异常
  window.addEventListener('error', (e) => {
    try {
      localStorage.setItem('r31perr', String(e.message).slice(0, 200));
      localStorage.setItem('r31pstack', String((e.error && e.error.stack) || '').slice(0, 900));
    } catch {
      /* 调试埋点失败静默 */
    }
  });
  window.addEventListener('unhandledrejection', (e) => {
    try {
      localStorage.setItem('r31perr', 'REJ ' + String(e.reason).slice(0, 200));
    } catch {
      /* 调试埋点失败静默 */
    }
  });
  const root = createRoot(host);
  root.render(<FluxDebuggerPanelMount />);
}

function FluxDebuggerPanelMount() {
  const [mounted, setMounted] = useState<{
    Panel: React.ComponentType<{ controller: FluxDebuggerKernel }>;
    controller: FluxDebuggerKernel;
  } | null>(null);

  /** R3.1（plan 2719）：attach fail-closed 需 ERP bearer token——从 shell authStore 持久化读。 */
  const readShellToken = (): string | null => {
    try {
      const raw = sessionStorage.getItem('auth:v2');
      if (!raw) return null;
      const parsed = JSON.parse(raw);
      const token = parsed?.state?.token;
      if (!token) return null;
      return typeof token === 'string' ? token : (token.accessToken ?? null);
    } catch {
      return null;
    }
  };

  const mountPanel = () => {
    const shellToken = readShellToken();
    if (!shellToken) return; // 未登录（无 token）→ attach 必被拒，等轮询重试
    void loadModule().then((mod) => {
      if (!mod?.NopDebuggerPanel) return;
      const gatewayUrl = window.__NOP_DEBUGGER__?.gateway?.url;
      const controller = mod.createNopDebugger({
        id: 'erp-main-recording',
        exposeAutomationApi: true,
        capturePerformance: false,
        ...(gatewayUrl ? { gateway: { url: gatewayUrl, token: shellToken } } : {}),
      });
      mod.installNopDebuggerWindowFlag?.({ exposeAutomationApi: true });
      // R3.1 修复：NopDebuggerPanel 内部使用 hooks——必须以 JSX 组件渲染
      //（直接函数调用会抛 React #321，面板静默空白）
      setMounted({
        Panel: mod.NopDebuggerPanel as React.ComponentType<{ controller: FluxDebuggerKernel }>,
        controller,
      });
    });
  };

  useEffect(() => {
    // R3.1（plan 2719）：E2E 经 spec 层在页面 boot 后置位 flag——有界轮询兜底
    const tryMount = () => {
      if (mounted) return;
      if (isFluxDebuggerEnabled()) void mountPanel(); // token 缺失时 mountPanel 内部静默重试
    };
    tryMount();
    const pollTimer = setInterval(tryMount, 1000);
    return () => clearInterval(pollTimer);
  }, [mounted]);

  const hostRef = useRef<HTMLDivElement | null>(null);
  useEffect(() => {
    if (!mounted || !hostRef.current) return;
    const root = createRoot(hostRef.current);
    const { Panel, controller } = mounted;
    root.render(
      <I18nextProvider i18n={i18n}>
        <Panel controller={controller} />
      </I18nextProvider>,
    );
    return () => root.unmount();
  }, [mounted]);

  return <div ref={hostRef} data-testid="flux-debugger-panel-mount" />;
}
