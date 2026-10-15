import type { ReactNode } from 'react';
import { ErrorBoundary } from '@nop-chaos/core';
import { useTranslation } from 'react-i18next';

function RootErrorFallback() {
  const { t } = useTranslation();

  return (
    <div className="flex min-h-screen flex-col items-center justify-center gap-4 bg-background p-8 text-center">
      <h1 className="text-xl font-semibold text-foreground">{t('errors.appCrashTitle')}</h1>
      <p className="max-w-md text-sm text-muted-foreground">{t('errors.appCrashDescription')}</p>
      <button
        type="button"
        className="rounded-md border border-[hsl(var(--border))] px-4 py-1.5 text-sm text-foreground transition-colors hover:bg-muted"
        onClick={() => window.location.reload()}
      >
        {t('common.reload')}
      </button>
    </div>
  );
}

/**
 * Top-level error boundary for the host shell.
 *
 * `RouteRenderer` already guards per-page render errors, but nothing wraps
 * `AppRoutes` / `AppShell` themselves: a throw during route construction (e.g.
 * `flattenMenus` on a malformed menu response) would blank the whole app with no
 * recovery path. This boundary renders a full-screen fallback with a reload action
 * instead.
 */
export function RootErrorBoundary({ children }: { children: ReactNode }) {
  return <ErrorBoundary fallback={<RootErrorFallback />}>{children}</ErrorBoundary>;
}
