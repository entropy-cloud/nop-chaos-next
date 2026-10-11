import { lazy } from 'react';
import type { ComponentProps } from 'react';

// flux 引擎组的唯一异步边界：引擎 + 样式 + echarts/recharts 等重库整体保持
// 延迟拆分（引擎包是单文件预打包产物，内部静态依赖 echarts/recharts，一旦
// 静态引入宿主启动图，重库必然进首屏）。main.tsx 引导时通过 preloadFluxRuntime
// 预热，首访 flux 页面不出现加载态。
const LazyFluxRouteRenderer = lazy(async () => {
  const runtime = await import('../flux/runtime');
  await runtime.loadFluxRuntimeStyles();
  return { default: runtime.FluxRouteRenderer };
});

export function preloadFluxRuntime() {
  void import('../flux/runtime')
    .then((runtime) => runtime.loadFluxRuntimeStyles())
    .catch(() => {
      // 预热失败静默：导航到 flux 页时 lazy() 会重新加载并把错误交给 ErrorBoundary
    });
}

export function FluxRouteEntry(props: ComponentProps<typeof LazyFluxRouteRenderer>) {
  return <LazyFluxRouteRenderer {...props} />;
}
