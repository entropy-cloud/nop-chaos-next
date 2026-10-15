import {
  MAIN_APP_NAME,
  createMainPackageContext,
  normalizePath,
  repoRoot,
} from './main-bundle-package-graph.mjs';

function includesAny(id, segments) {
  return segments.some((segment) => id.includes(segment));
}

function getNodeModulePackageName(filePath) {
  const normalizedFilePath = normalizePath(filePath);
  const matches = [
    ...normalizedFilePath.matchAll(
      /\/node_modules\/(?:\.pnpm\/[^/]+\/node_modules\/)?((?:@[^/]+\/)?[^/]+)/g,
    ),
  ];
  const packageName = matches.at(-1)?.[1];

  return packageName || undefined;
}

function getMainPathBasedPackageChunkName(filePath) {
  const normalizedFilePath = normalizePath(filePath);

  if (includesAny(normalizedFilePath, ['/flux-lib/ui/', '/node_modules/@nop-chaos/ui/'])) {
    // chart 组件只被 flux 引擎（懒加载）和图表页消费，静态依赖 recharts——
    // 单独成 chunk，避免整包分组把它并进急加载的 pkg-ui（recharts 随之进首屏）。
    if (includesAny(normalizedFilePath, ['/components/ui/chart'])) {
      return 'pkg-ui-chart';
    }

    return 'pkg-ui';
  }

  if (includesAny(normalizedFilePath, ['/packages/shared/', '/node_modules/@nop-chaos/shared/'])) {
    return 'pkg-shared';
  }

  if (includesAny(normalizedFilePath, ['/packages/core/', '/node_modules/@nop-chaos/core/'])) {
    return 'pkg-core';
  }

  return undefined;
}

function getMainHostRuntimeChunkName(filePath) {
  const normalizedFilePath = normalizePath(filePath);

  if (includesAny(normalizedFilePath, ['/src/main.tsx', '/src/App.tsx'])) {
    return 'host-entry';
  }

  if (includesAny(normalizedFilePath, ['/src/flux/'])) {
    return 'host-flux-runtime';
  }

  return 'host-runtime';
}

export function getMainChunkGroupName(filePath, context = createMainPackageContext(repoRoot)) {
  const normalizedFilePath = normalizePath(filePath);

  if (includesAny(normalizedFilePath, ['/src/flux/'])) {
    return 'host-flux-runtime';
  }

  if (
    includesAny(normalizedFilePath, [
      '/src/config/',
      '/src/services/',
      '/src/store/',
      '/src/styles/',
    ])
  ) {
    return 'host-app-state';
  }

  if (normalizedFilePath.includes('/src/router/AppShell')) {
    return 'shell-core';
  }

  if (
    includesAny(normalizedFilePath, [
      '/src/pages/help/',
      '/src/pages/settings/',
      '/src/pages/plugins/',
      '/src/pages/data-management/',
    ])
  ) {
    return 'page-secondary';
  }

  if (
    includesAny(normalizedFilePath, ['/src/pages/dashboard/', '/src/components/common/MetricCard'])
  ) {
    return 'page-dashboard';
  }

  if (includesAny(normalizedFilePath, ['/src/pages/flow-editor/'])) {
    return 'page-flow-editor';
  }

  if (includesAny(normalizedFilePath, ['/src/pages/ai-workbench/'])) {
    return 'page-ai-workbench';
  }

  const pathBasedPackageChunkName = getMainPathBasedPackageChunkName(normalizedFilePath);

  if (pathBasedPackageChunkName) {
    return pathBasedPackageChunkName;
  }

  const linkedNodeModulePackageName = getNodeModulePackageName(normalizedFilePath);

  // flux 引擎包（file: tgz）自带异步 chunk（echarts-setup/chart-renderer/
  // three-canvas 等懒实现）：每个文件独立成组，保住包内动态 import 边界——
  // 若与 index.js 同组合并，包内懒加载会坍缩回主 chunk（重库随之急加载）。
  // 主入口 index.js 与其 style.css 走常规 pkg-nop-chaos-flux 组。
  if (linkedNodeModulePackageName === '@nop-chaos/flux') {
    const fluxDistBasename = normalizedFilePath.split('/').pop() ?? '';
    if (fluxDistBasename !== 'index.js' && !fluxDistBasename.endsWith('.css')) {
      return `pkg-flux-async-${fluxDistBasename.replace(/\.js$/, '')}`;
    }
  }

  if (linkedNodeModulePackageName?.startsWith('@nop-chaos/')) {
    return getPackageChunkName(linkedNodeModulePackageName);
  }

  const packageEntry = context.resolvePackageEntryByFile(filePath);

  if (packageEntry && packageEntry.name !== MAIN_APP_NAME) {
    return getPackageChunkName(packageEntry.name);
  }

  if (
    includesAny(normalizedFilePath, [
      '/src/main.tsx',
      '/src/App.tsx',
      '/src/components/common/',
      '/src/components/plugin/',
      '/src/components/layout/',
      '/src/components/auth/',
      '/src/extensions/',
      '/src/hooks/',
      '/src/lib/',
      '/src/pages/auth/',
      '/src/pages/errors/',
      '/src/plugins/',
      '/src/router/AppRoutes',
      '/src/router/RouteRenderer',
      '/src/router/pageRegistry',
    ])
  ) {
    return getMainHostRuntimeChunkName(normalizedFilePath);
  }

  if (!normalizedFilePath.includes('node_modules')) {
    return undefined;
  }

  const nodeModulePackageName = getNodeModulePackageName(normalizedFilePath);

  if (!nodeModulePackageName) {
    return 'vendor-misc';
  }

  return getPackageChunkName(nodeModulePackageName);
}

function toChunkName(prefix, packageName) {
  return `${prefix}-${packageName.replace(/^@/, '').replace(/\//g, '-').replace(/\./g, '-')}`;
}

export function getWorkspaceChunkName(packageName) {
  if (packageName === '@nop-chaos/ui') {
    return 'pkg-ui';
  }

  if (packageName === '@nop-chaos/core') {
    return 'pkg-core';
  }

  if (packageName === '@nop-chaos/shared') {
    return 'pkg-shared';
  }

  return toChunkName('pkg', packageName);
}

export function getVendorChunkName(packageName) {
  if (
    packageName === '@base-ui/react' ||
    packageName === '@base-ui/utils' ||
    packageName.startsWith('@floating-ui/') ||
    packageName === 'tabbable'
  ) {
    return 'vendor-base-ui';
  }

  if (
    packageName === 'react-day-picker' ||
    packageName === 'date-fns' ||
    packageName.startsWith('@date-fns/')
  ) {
    return 'vendor-date';
  }

  if (packageName === 'embla-carousel' || packageName.startsWith('embla-carousel-')) {
    return 'vendor-embla';
  }

  if (packageName === 'cmdk') {
    return 'vendor-cmdk';
  }

  if (
    packageName === 'mobx' ||
    packageName === 'mobx-react' ||
    packageName === 'mobx-react-lite' ||
    packageName === 'mobx-state-tree'
  ) {
    return 'vendor-mobx';
  }

  if (
    packageName === 'react-overlays' ||
    packageName === 'react-transition-group' ||
    packageName === 'dom-helpers' ||
    packageName === 'uncontrollable'
  ) {
    return 'vendor-react-overlays';
  }

  if (packageName === 'monaco-editor' || packageName.startsWith('@codingame/')) {
    return 'vendor-monaco-editor';
  }

  if (
    packageName === 'codemirror' ||
    packageName.startsWith('@codemirror/') ||
    packageName.startsWith('@lezer/')
  ) {
    return 'vendor-codemirror';
  }

  if (
    packageName === 'echarts' ||
    packageName === 'zrender' ||
    packageName === 'echarts-wordcloud'
  ) {
    return 'vendor-echarts';
  }

  if (packageName === 'react' || packageName === 'react-dom' || packageName === 'scheduler') {
    return 'vendor-react';
  }

  if (
    packageName === 'react-router' ||
    packageName === 'react-router-dom' ||
    packageName === 'history'
  ) {
    return 'vendor-react-router';
  }

  if (packageName.startsWith('@tanstack/')) {
    return 'vendor-tanstack-react-query';
  }

  if (
    packageName === 'i18next' ||
    packageName === 'react-i18next' ||
    packageName === 'i18next-browser-languagedetector' ||
    packageName === 'i18next-http-backend'
  ) {
    return 'vendor-i18next';
  }

  if (packageName === 'systemjs') {
    return 'vendor-systemjs';
  }

  if (packageName === 'recharts') {
    return 'vendor-recharts';
  }

  if (packageName === '@xyflow/react') {
    return 'vendor-xyflow-react';
  }

  if (
    packageName === 'markdown-it' ||
    packageName === 'markdown-it-html5-media' ||
    packageName === 'linkify-it' ||
    packageName === 'mdurl' ||
    packageName === 'uc.micro' ||
    packageName === 'punycode'
  ) {
    return 'vendor-markdown-it';
  }

  if (packageName === 'jsbarcode') {
    return 'vendor-jsbarcode';
  }

  if (
    packageName === 'react-color' ||
    packageName === 'reactcss' ||
    packageName === 'tinycolor2' ||
    packageName === 'material-colors'
  ) {
    return 'vendor-react-color';
  }

  if (packageName === 'tinymce') {
    return 'vendor-tinymce';
  }

  if (packageName === 'froala-editor') {
    return 'vendor-froala-editor';
  }

  if (
    packageName === 'react-pdf' ||
    packageName === 'make-cancellable-promise' ||
    packageName === 'make-event-props'
  ) {
    return 'vendor-react-pdf';
  }

  if (packageName === 'react-cropper' || packageName === 'cropperjs') {
    return 'vendor-react-cropper';
  }

  if (packageName === 'react-json-view') {
    return 'vendor-react-json-view';
  }

  if (packageName === 'lodash' || packageName === 'lodash-es') {
    return 'vendor-lodash';
  }

  if (
    packageName === 'exceljs' ||
    packageName === 'xlsx' ||
    packageName === 'pdfjs-dist' ||
    packageName === 'hls.js' ||
    packageName === 'mpegts.js' ||
    packageName === 'sonner' ||
    packageName === 'lucide-react' ||
    packageName === 'zustand' ||
    packageName === '@fortawesome/fontawesome-free'
  ) {
    return toChunkName('vendor', packageName);
  }

  return 'vendor-misc';
}

export function getPackageChunkName(packageName) {
  if (packageName.startsWith('@nop-chaos/')) {
    return getWorkspaceChunkName(packageName);
  }

  return getVendorChunkName(packageName);
}
