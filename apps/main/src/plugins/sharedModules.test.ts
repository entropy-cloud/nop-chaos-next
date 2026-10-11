// @vitest-environment node
import { beforeEach, describe, expect, it, vi } from 'vitest';

// The rendering engine (flux) touches browser globals at import time; the
// tests below assert registration logic, not engine behaviour.
vi.mock('@nop-chaos/flux', () => ({ __fluxStub: true }));

import {
  registerHostSharedModules,
  registerBaseSharedModules,
  ensureFluxSharedModule,
  ensurePluginSharedModules,
  resetSharedModulesForTests,
  setFluxSharedModuleLoaderForTests,
  setPluginExtraModulesLoaderForTests,
} from './sharedModules';

describe('sharedModules', () => {
  beforeEach(() => {
    resetSharedModulesForTests();
  });

  it('registerHostSharedModules populates __NOP_SHARED__', () => {
    delete globalThis.__NOP_SHARED__;
    registerHostSharedModules();

    expect(globalThis.__NOP_SHARED__).toBeDefined();
    expect(globalThis.__NOP_SHARED__!.react).toBeDefined();
    expect(globalThis.__NOP_SHARED__!['@nop-chaos/shared']).toBeDefined();
    expect(globalThis.__NOP_SHARED__!.zustand).toBeDefined();
    expect(globalThis.__NOP_SHARED__!['@nop-chaos/shared']).not.toHaveProperty('setRefreshTokenFetcher');
  });

  it('registerHostSharedModules merges with existing entries', () => {
    globalThis.__NOP_SHARED__ = { existing: true };
    registerHostSharedModules();

    expect((globalThis.__NOP_SHARED__ as Record<string, unknown>).existing).toBe(true);
    expect(globalThis.__NOP_SHARED__!.react).toBeDefined();
  });

  it('registerBaseSharedModules is idempotent', () => {
    registerBaseSharedModules();
    registerBaseSharedModules();

    expect(globalThis.__NOP_SHARED__).toBeDefined();
  });

  it('registerBaseSharedModules defers the flux engine to the async registration', () => {
    registerBaseSharedModules();

    // flux 引擎是重库组（单文件静态依赖 echarts/recharts），一旦同步注册就会被
    // 打进宿主启动图——回归守卫：基础注册不得引入 flux。
    expect(globalThis.__NOP_SHARED__!['@nop-chaos/flux']).toBeUndefined();
  });

  it('ensureFluxSharedModule registers the flux engine as a shared module', async () => {
    const loader = vi.fn(async () => ({ __fluxStub: true }) as never);
    setFluxSharedModuleLoaderForTests(loader);

    await ensureFluxSharedModule();

    expect(loader).toHaveBeenCalledTimes(1);
    expect(globalThis.__NOP_SHARED__!['@nop-chaos/flux']).toEqual({ __fluxStub: true });
  });

  it('ensureFluxSharedModule is idempotent and deduplicates concurrent loads', async () => {
    const loader = vi.fn(async () => ({ __fluxStub: true }) as never);
    setFluxSharedModuleLoaderForTests(loader);

    await Promise.all([ensureFluxSharedModule(), ensureFluxSharedModule(), ensureFluxSharedModule()]);
    await ensureFluxSharedModule();

    expect(loader).toHaveBeenCalledTimes(1);
  });

  it('retries after a failed flux shared module load', async () => {
    const loader = vi
      .fn<() => Promise<unknown>>()
      .mockRejectedValueOnce(new Error('flux-chunk-boom'))
      .mockResolvedValueOnce({ __fluxStub: true });
    setFluxSharedModuleLoaderForTests(loader as () => Promise<typeof import('@nop-chaos/flux')>);

    await expect(ensureFluxSharedModule()).rejects.toThrow('flux-chunk-boom');
    await expect(ensureFluxSharedModule()).resolves.toBeUndefined();

    expect(loader).toHaveBeenCalledTimes(2);
    expect(globalThis.__NOP_SHARED__!['@nop-chaos/flux']).toEqual({ __fluxStub: true });
  });

  it('ensurePluginSharedModules registers recharts', async () => {
    await ensurePluginSharedModules();

    expect(globalThis.__NOP_SHARED__!.recharts).toBeDefined();
  }, 30000);

  it('ensurePluginSharedModules is idempotent', async () => {
    await ensurePluginSharedModules();
    await ensurePluginSharedModules();

    expect(globalThis.__NOP_SHARED__!.recharts).toBeDefined();
  }, 30000);

  it('deduplicates concurrent plugin extra module loads', async () => {
    const loader = vi.fn(async () => ({ marker: 'recharts' } as never));
    setPluginExtraModulesLoaderForTests(loader);

    await Promise.all([ensurePluginSharedModules(), ensurePluginSharedModules(), ensurePluginSharedModules()]);

    expect(loader).toHaveBeenCalledTimes(1);
    expect(globalThis.__NOP_SHARED__!.recharts).toEqual({ marker: 'recharts' });
  });

  it('retries after a failed extra module load', async () => {
    const loader = vi
      .fn<() => Promise<unknown>>()
      .mockRejectedValueOnce(new Error('boom'))
      .mockResolvedValueOnce({ marker: 'retry-success' });
    setPluginExtraModulesLoaderForTests(loader as () => Promise<typeof import('recharts')>);

    await expect(ensurePluginSharedModules()).rejects.toThrow('boom');
    await expect(ensurePluginSharedModules()).resolves.toBeUndefined();

    expect(loader).toHaveBeenCalledTimes(2);
    expect(globalThis.__NOP_SHARED__!.recharts).toEqual({ marker: 'retry-success' });
  });
});
