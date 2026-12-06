import '@nop-chaos/flux/style.css';
import '../styles/flux-spacing.css';
import '../styles/flux-dashboard-view.css';
import { useEffect, useMemo, useState } from 'react';
import { useLocation, useNavigate } from 'react-router-dom';
import { useTranslation } from 'react-i18next';
import { createDefaultFluxEnv, createFluxSchemaRenderer } from '@nop-chaos/flux';
import type { FluxSchema } from '@nop-chaos/flux';
import { applyPageTransformers } from '@nop-chaos/extension-host';
import { Card, CardContent, CardHeader, CardTitle } from '@nop-chaos/ui';
import { createMainFluxEnv } from './adapter';
import { isFluxStrictValidationRequested } from './fluxDebug';
import { installFluxDebuggerKernel, type FluxDebuggerKernel } from './fluxDebugger';
import { fetchFluxPage } from './providers';
import { shouldResetFluxState } from './state';

interface FluxRouteRendererProps {
  schemaPath: string;
  title?: string;
}

const FluxSchemaRenderer = createFluxSchemaRenderer();

// 路由参数注入页面作用域：hash 路由（#/Page?indexId=x）上的 query 是页面 api
// url 表达式（如 ?indexId=${indexId}）的唯一来源——flux 运行时只读
// location.search（SPA 下恒为空），不解析 hash query，必须在宿主层透传
// 必须读 window.location.hash：HashRouter 下 react-router 的 location.hash 恒为空
// （路径与 query 在 pathname/search），传入它会得到空参数。
function parseHashQuery(): Record<string, string> | undefined {
  const hash = window.location.hash;
  const qIdx = hash.indexOf('?');
  if (qIdx < 0) return undefined;
  const params = new URLSearchParams(hash.slice(qIdx + 1));
  const out: Record<string, string> = {};
  params.forEach((value, key) => {
    out[key] = value;
  });
  return Object.keys(out).length > 0 ? out : undefined;
}

export function FluxRouteRenderer({ schemaPath, title }: FluxRouteRendererProps) {
  // 禁用 React Compiler 对本组件的 memoization：编译产物把 hash 路由参数（routeParams →
  // FluxSchemaRenderer 的 data 种子）跨路由错误复用，${id} 恒 undefined（浏览器 A/B 实证：
  // 任何渲染期副作用令编译器 bail-out 时行为正常；纯函数体时 3/3 复现参数丢失）。
  'use no memo';
  const { t } = useTranslation();
  const navigate = useNavigate();
  const [resolvedSchemaPath, setResolvedSchemaPath] = useState(schemaPath);
  const [schema, setSchema] = useState<FluxSchema | null>(null);
  const [error, setError] = useState<string | null>(null);

  const env = useMemo(
    () =>
      createDefaultFluxEnv({
        ...createMainFluxEnv({
          navigate: (to, options) => {
            if (typeof to === 'number') {
              navigate(to);
              return;
            }

            navigate(to, options);
          },
        }),
      }),
    [navigate],
  );

  // nop-debugger kernel (runtime-gated; packaging always present, enablement separate).
  // Wires controller.plugin + decorateEnv + onActionError into <FluxSchemaRenderer>.
  const [fluxDebugger, setFluxDebugger] = useState<FluxDebuggerKernel | null>(null);
  useEffect(() => {
    let cancelled = false;
    void installFluxDebuggerKernel().then((controller) => {
      if (!cancelled) setFluxDebugger(controller);
    });
    return () => {
      cancelled = true;
    };
  }, []);

  const baseEnv = env;
  const resolvedEnv = useMemo(() => {
    if (fluxDebugger?.decorateEnv) {
      return fluxDebugger.decorateEnv(baseEnv) as typeof baseEnv;
    }
    return baseEnv;
  }, [baseEnv, fluxDebugger]);

  // Identity-stable plugins array (a fresh array each render restarts compilation).
  const debuggerPlugins = useMemo(
    () =>
      fluxDebugger?.plugin ? ([fluxDebugger.plugin] as unknown as readonly unknown[]) : undefined,
    [fluxDebugger],
  );
  const debuggerHandlers = useMemo(
    () => ({
      onRuntimeChange: (runtime: unknown) => fluxDebugger?.setRuntime?.(runtime),
      onComponentRegistryChange: (registry: unknown) =>
        fluxDebugger?.setComponentRegistry?.(registry),
      onActionScopeChange: (scope: unknown) => fluxDebugger?.setActionScope?.(scope),
      onActionError: fluxDebugger?.onActionError
        ? (error: unknown, ctx: unknown) => fluxDebugger.onActionError!(error, ctx)
        : undefined,
    }),
    [fluxDebugger],
  );

  const hasStaleState = shouldResetFluxState(resolvedSchemaPath, schemaPath);
  const visibleSchema = hasStaleState ? null : schema;
  const visibleError = hasStaleState ? null : error;

  // 路由参数注入页面作用域：hash 路由（#/Page?indexId=x）上的 query 是页面 api
  // url 表达式（如 ?indexId=${indexId}）的唯一来源——flux 运行时只读
  // location.search（SPA 下恒为空），不解析 hash query，必须在宿主层透传
  // schemaPath 变化意味着路由变化，重新取当前 hash 的 query
  // location.hash 必须进依赖：parseHashQuery 读 window.location.hash（非响应式全局），
  // React Compiler 在函数体无副作用时会跨渲染复用该 memo，导致 hash 变化后仍返回旧值
  // （实测 id 路由参数丢失 → ${id} 恒 undefined）。location 来自 react-router，hash 变化必触发重渲染。
  const routerLocation = useLocation();
  // routerLocation 仅作响应式触发（hash 路由变化必重渲染）；实际参数仍读 window.location.hash。
  // 依赖含 routerLocation 与 schemaPath，配合 'use no memo' 指令避免编译器跨路由复用该值。
  const routeParams = useMemo(
    () => parseHashQuery(),
    [schemaPath, routerLocation.hash, routerLocation.pathname, routerLocation.search],
  );

  useEffect(() => {
    const controller = new AbortController();

    void fetchFluxPage(schemaPath, controller.signal)
      .then((value) =>
        applyPageTransformers(value, {
          schemaPath,
          pageType: 'flux',
        }),
      )
      .then((transformed) => {
        setResolvedSchemaPath(schemaPath);
        setSchema(transformed);
        setError(null);
      })
      .catch((reason: unknown) => {
        if (controller.signal.aborted) {
          return;
        }

        setResolvedSchemaPath(schemaPath);
        setSchema(null);
        setError(reason instanceof Error ? reason.message : t('flux.page.loadFailed'));
      });

    return () => {
      controller.abort(new Error('Flux route renderer unmounted'));
    };
  }, [schemaPath, t]);

  // 缺省关闭（严格模式会把封闭属性模型渲染器上的未知属性升级为 error 并丢弃该属性），
  // 构建期 VITE_FLUX_STRICT_VALIDATION=true 或运行时开关（见 isFluxStrictValidationRequested）打开。
  const strictValidation =
    import.meta.env.VITE_FLUX_STRICT_VALIDATION === 'true' || isFluxStrictValidationRequested();

  if (visibleError) {
    return (
      <Card className="theme-card border-destructive/40">
        <CardHeader>
          <CardTitle>{title ?? t('flux.page.title')}</CardTitle>
        </CardHeader>
        <CardContent className="text-sm text-destructive">{visibleError}</CardContent>
      </Card>
    );
  }

  if (!visibleSchema) {
    return (
      <Card className="theme-card">
        <CardHeader>
          <CardTitle>{title ?? t('flux.page.title')}</CardTitle>
        </CardHeader>
        <CardContent className="text-sm text-muted-foreground">{t('common.loading')}</CardContent>
      </Card>
    );
  }

  return (
    <FluxSchemaRenderer
      schema={visibleSchema}
      schemaUrl={schemaPath}
      data={routeParams}
      env={resolvedEnv}
      plugins={debuggerPlugins as never}
      strictValidation={strictValidation}
      onRuntimeChange={debuggerHandlers.onRuntimeChange}
      onComponentRegistryChange={debuggerHandlers.onComponentRegistryChange}
      onActionScopeChange={debuggerHandlers.onActionScopeChange}
      onActionError={debuggerHandlers.onActionError}
    />
  );
}
