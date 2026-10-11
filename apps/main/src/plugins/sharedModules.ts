import * as ReactLib from 'react';
// eslint-disable-next-line no-restricted-imports -- intentional: full module re-exported for plugin system module federation
import * as ReactDOMLib from 'react-dom';
import * as ReactJsxDevRuntimeLib from 'react/jsx-dev-runtime';
import * as ReactJsxRuntimeLib from 'react/jsx-runtime';
import * as ReactQueryLib from '@tanstack/react-query';
import * as ReactRouterDomLib from 'react-router-dom';
import * as ZustandLib from 'zustand';
import * as I18NextLib from 'i18next';
import * as ReactI18NextLib from 'react-i18next';
import * as LucideReactLib from 'lucide-react';
import * as SonnerLib from 'sonner';
import * as SharedLib from '@nop-chaos/shared';
import { registerSharedModules } from '@nop-chaos/core';
import * as UiLib from '@nop-chaos/ui';

const SHARED_MODULE_NAMES = SharedLib.SHARED_MODULE_NAMES;

// flux 引擎是重库组（引擎包单文件静态依赖 echarts/recharts）：必须保持异步
// chunk 拆分，不能静态引入宿主启动图。注册改走 ensureFluxSharedModule，在
// 远程代码（extensions）加载前完成；扩展必须复用宿主 flux 实例——宿主 flux
// env 接线宿主 http adapter/auth，renderer registry 是全局单例（第二份副本
// 会让 custom renderer 注册失效）。
const FLUX_MODULE_NAME = '@nop-chaos/flux';
const ASYNC_SHARED_MODULE_NAMES: readonly string[] = [FLUX_MODULE_NAME];

declare global {
  var __NOP_SHARED__: Record<string, unknown> | undefined;
}

const { setAuthConfig: _setAuthConfig, resetAuthConfig: _resetAuthConfig, setRefreshTokenFetcher: _setRefreshTokenFetcher, ...pluginSafeSharedLib } = SharedLib;
const { setI18nGetter: _setI18nGetter, ...pluginSafeUiLib } = UiLib;

/**
 * Module namespace for the synchronous names in the canonical
 * `SHARED_MODULE_NAMES` contract (async names are registered via
 * `ensureFluxSharedModule` after their chunk loads). Keys must match the
 * contract exactly; drift is rejected at module initialization so the runtime
 * registration can never disagree with the documented shared-module surface.
 */
const sharedModuleLibs: Record<string, unknown> = {
  react: ReactLib,
  'react-dom': ReactDOMLib,
  'react/jsx-dev-runtime': ReactJsxDevRuntimeLib,
  'react/jsx-runtime': ReactJsxRuntimeLib,
  'react-router-dom': ReactRouterDomLib,
  zustand: ZustandLib,
  '@tanstack/react-query': ReactQueryLib,
  '@nop-chaos/shared': pluginSafeSharedLib,
  '@nop-chaos/ui': pluginSafeUiLib,
  i18next: I18NextLib,
  'react-i18next': ReactI18NextLib,
  'lucide-react': LucideReactLib,
  sonner: SonnerLib,
};

const syncSharedModuleNames = SHARED_MODULE_NAMES.filter(
  (name) => !ASYNC_SHARED_MODULE_NAMES.includes(name),
);

const baseSharedModules: Record<string, unknown> = {};

for (const name of syncSharedModuleNames) {
  const moduleRef = sharedModuleLibs[name];

  if (moduleRef === undefined) {
    throw new Error(
      `Shared module '${name}' is missing from the host registration (contract drift: ` +
        'every name in SHARED_MODULE_NAMES must be provided by the host)',
    );
  }

  baseSharedModules[name] = moduleRef;
}

for (const name of Object.keys(sharedModuleLibs)) {
  if (!SHARED_MODULE_NAMES.includes(name)) {
    throw new Error(
      `Shared module '${name}' is provided by the host but absent from SHARED_MODULE_NAMES ` +
        '(contract drift: remove it from the host or extend the canonical list)',
    );
  }
}

for (const name of ASYNC_SHARED_MODULE_NAMES) {
  if (!SHARED_MODULE_NAMES.includes(name)) {
    throw new Error(
      `Async shared module '${name}' is absent from SHARED_MODULE_NAMES (contract drift: ` +
        'async names must stay part of the canonical shared-module contract)',
    );
  }
}

let didRegisterBaseModules = false;
let didRegisterPluginExtraModules = false;
let pluginExtraModulesPromise: Promise<void> | null = null;
let pluginExtraModulesLoader: () => Promise<typeof import('recharts')> = () => import('recharts');

async function defaultFluxModuleLoader(): Promise<typeof import('@nop-chaos/flux')> {
  // 只加载引擎模块。flux 样式不在这里动态导入：动态 CSS 会生成 JS facade
  // chunk，被 host 层 chunk 反向引用（analyze:chunks 的 reverse-layer 违规）；
  // 样式由 FluxRouteRenderer 静态引入，随引擎组 chunk 一起加载。
  return import('@nop-chaos/flux');
}

let didRegisterFluxModule = false;
let fluxModulePromise: Promise<void> | null = null;
let fluxModuleLoader: () => Promise<typeof import('@nop-chaos/flux')> = defaultFluxModuleLoader;

export function registerHostSharedModules() {
  globalThis.__NOP_SHARED__ = {
    ...(globalThis.__NOP_SHARED__ ?? {}),
    ...baseSharedModules,
  };
}

export function registerBaseSharedModules() {
  registerHostSharedModules();

  if (didRegisterBaseModules) {
    return;
  }

  registerSharedModules(baseSharedModules);
  didRegisterBaseModules = true;
}

export function resetSharedModulesForTests() {
  didRegisterBaseModules = false;
  didRegisterPluginExtraModules = false;
  pluginExtraModulesPromise = null;
  pluginExtraModulesLoader = () => import('recharts');
  didRegisterFluxModule = false;
  fluxModulePromise = null;
  fluxModuleLoader = defaultFluxModuleLoader;
  delete globalThis.__NOP_SHARED__;
}

export function setPluginExtraModulesLoaderForTests(
  loader: () => Promise<typeof import('recharts')>,
) {
  pluginExtraModulesLoader = loader;
}

export function setFluxSharedModuleLoaderForTests(
  loader: () => Promise<typeof import('@nop-chaos/flux')>,
) {
  fluxModuleLoader = loader;
}

/**
 * Loads the flux engine chunk and registers it as a shared module. Extensions
 * may import `@nop-chaos/flux` at module-evaluation time, so extension
 * bootstrap awaits this before loading any remote code.
 */
export async function ensureFluxSharedModule(): Promise<void> {
  if (didRegisterFluxModule) {
    return;
  }

  if (!fluxModulePromise) {
    fluxModulePromise = fluxModuleLoader()
      .then((fluxLib) => {
        const fluxRegistration: Record<string, unknown> = {
          [FLUX_MODULE_NAME]: fluxLib,
        };

        globalThis.__NOP_SHARED__ = {
          ...(globalThis.__NOP_SHARED__ ?? {}),
          ...fluxRegistration,
        };
        registerSharedModules(fluxRegistration);
        didRegisterFluxModule = true;
      })
      .catch((error: unknown) => {
        fluxModulePromise = null;
        throw error;
      });
  }

  await fluxModulePromise;
}

async function ensurePluginExtraSharedModules() {
  if (didRegisterPluginExtraModules) {
    return;
  }

  if (!pluginExtraModulesPromise) {
    pluginExtraModulesPromise = pluginExtraModulesLoader()
      .then((rechartsModule) => {
        const pluginExtraSharedModules = {
          recharts: rechartsModule,
        };

        globalThis.__NOP_SHARED__ = {
          ...(globalThis.__NOP_SHARED__ ?? {}),
          ...pluginExtraSharedModules,
        };
        registerSharedModules(pluginExtraSharedModules);
        didRegisterPluginExtraModules = true;
      })
      .catch((error: unknown) => {
        pluginExtraModulesPromise = null;
        throw error;
      });
  }

  await pluginExtraModulesPromise;
}

export async function ensurePluginSharedModules(): Promise<void> {
  registerBaseSharedModules();
  await ensurePluginExtraSharedModules();
}
