// flux 引擎组加载入口。CSS 必须用动态 import 挂载：静态 CSS 导入会落在未分组
// 模块上，被 rolldown 拆成独立 JS facade chunk，触发 analyze:chunks 的
// reverse-layer 违规（动态 CSS 则作为注入辅助并入 host-flux-runtime chunk）。
// 引擎 + echarts/recharts 等重库随本入口整体保持异步拆分。
export async function loadFluxRuntimeStyles(): Promise<void> {
  await import('@nop-chaos/flux/style.css');
  await import('../styles/flux-spacing.css');
}

export { FluxRouteRenderer } from './FluxRouteRenderer';
