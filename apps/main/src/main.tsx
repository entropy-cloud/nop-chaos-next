// 开启 flux 严格校验模式：未知 schema 字段（如 tabs 而非 items）升级为 error 级 diagnostic，
// console 可见。注意：绝不可设 __FLUX_FAIL_ON_SCHEMA_DIAGNOSTICS__ = true —— SchemaRenderer
// 在 strictMode && shouldFailOnSchemaDiagnostics() 时会把 error 级诊断直接转成编译失败
// （compiledRoot 恒 null → 页面永久 "Schema is preparing."），而宿主页面 schema 允许存在
// 宿主自有字段（collapsable/onEvent/mode 等），error 级诊断只上报不阻断渲染。
(globalThis as unknown as Record<string, unknown>).__FLUX_STRICT_VALIDATION__ = true;

import React from 'react';
import ReactDOM from 'react-dom/client';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { HashRouter } from 'react-router-dom';
import { Toaster } from '@nop-chaos/ui';
import { I18nextProvider } from 'react-i18next';
// 基础样式必须先于 App 模块图求值：App → RouteRenderer → FluxRouteRenderer 会引入
// flux-spacing.css，其 unlayered :root 的 F-token 覆盖依赖"后注入胜出"；若 App 先求值，
// flux-spacing.css 会注入到 theme-tokens 之前，整块 token 对齐被上游 :root 默认值压掉
// （实测 --table-row-height / --table-header-bg / --space-form-item-gap 全部失效）。
import './styles/tailwind.css';
import '@nop-chaos/theme-tokens/styles.css';
import './styles/flux-host-token-extension.css';
import '@nop-chaos/ui/styles.css';
import './styles/index.css';
import App from './App';
import { ConfirmDialogHost } from './components/common/ConfirmDialogHost';
import { RootErrorBoundary } from './components/common/RootErrorBoundary';
import i18n from './config/i18n';
import { resolveShellProfile } from './config/profile';
import { bootstrapExtensions } from './extensions/bootstrap';
import './config/i18n';

const queryClient = new QueryClient({
  defaultOptions: {
    queries: {
      staleTime: 60_000,
      refetchOnWindowFocus: false,
      retry: (failureCount, error) => {
        if (error instanceof Error && /401|403|404/.test(error.message)) {
          return false;
        }

        return failureCount < 1;
      },
    },
  },
});

function renderApp() {
  ReactDOM.createRoot(document.getElementById('root')!).render(
    <QueryClientProvider client={queryClient}>
      <I18nextProvider i18n={i18n}>
        <HashRouter>
          <RootErrorBoundary>
            <App />
          </RootErrorBoundary>
          <ConfirmDialogHost />
          <Toaster richColors position="top-right" />
        </HashRouter>
      </I18nextProvider>
    </QueryClientProvider>,
  );
}

function renderBootstrapFallback(error: Error) {
  const rootEl = document.getElementById('root');
  if (!rootEl) return;

  const fallbackHeading = i18n.isInitialized
    ? i18n.t('errors.bootstrapFailed')
    : 'Bootstrap failed';
  const fallbackDescription = i18n.isInitialized
    ? i18n.t('errors.bootstrapDescription')
    : 'The application could not finish startup.';

  const heading = document.createElement('h1');
  heading.textContent = fallbackHeading;
  heading.style.fontSize = '1.25rem';
  heading.style.fontWeight = '600';

  const description = document.createElement('p');
  description.textContent = fallbackDescription;
  description.style.fontSize = '0.95rem';

  const message = document.createElement('p');
  message.textContent = error.message;
  message.style.fontSize = '0.875rem';

  const container = document.createElement('div');
  container.style.display = 'flex';
  container.style.minHeight = '100vh';
  container.style.alignItems = 'center';
  container.style.justifyContent = 'center';
  container.style.flexDirection = 'column';
  container.style.gap = '1rem';
  container.style.padding = '2rem';
  container.style.textAlign = 'center';

  container.appendChild(heading);
  container.appendChild(description);
  container.appendChild(message);
  rootEl.appendChild(container);
}

export async function bootstrap() {
  try {
    console.error('[r31dbg] bootstrap: profile');
    resolveShellProfile();
    console.error('[r31dbg] bootstrap: extensions begin');
    await bootstrapExtensions();
    console.error('[r31dbg] bootstrap: extensions done, rendering');
    renderApp();
  } catch (error: unknown) {
    const message = error instanceof Error ? error.message : 'Unknown bootstrap error';
    renderBootstrapFallback(new Error(message));
  }
}

void bootstrap();
// R3.1（nop-entropy plan 2719）：面板 body 直挂独立 root——shell 树重挂载不影响
import('./flux/fluxDebuggerPanelMount').then((m) => m.mountFluxDebuggerPanel());
