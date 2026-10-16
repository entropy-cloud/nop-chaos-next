import { describe, expect, it, vi } from 'vitest';
import type { ShellExtension } from '@nop-chaos/shared';
import { DEFAULT_EXTENSION_TIMEOUT_MS, loadExtensions } from './loadExtensions';

describe('extension-host loadExtensions', () => {
  it('loads extensions from sources', async () => {
    const extension = { id: 'test-ext' };
    const loaded = await loadExtensions({
      sources: [{ id: 'test-ext', load: async () => ({ default: extension }) }],
      context: {
        logger: { info: vi.fn(), warn: vi.fn(), error: vi.fn() },
      },
    });

    expect(loaded).toHaveLength(1);
    expect(loaded[0].extension.id).toBe('test-ext');
  });

  it('skips disabled extensions', async () => {
    const loaded = await loadExtensions({
      sources: [
        {
          id: 'disabled-ext',
          load: async () => ({ default: { id: 'disabled-ext' } }),
          enabled: false,
        },
        { id: 'enabled-ext', load: async () => ({ default: { id: 'enabled-ext' } }) },
      ],
      context: {
        logger: { info: vi.fn(), warn: vi.fn(), error: vi.fn() },
      },
    });

    expect(loaded).toHaveLength(1);
    expect(loaded[0].extension.id).toBe('enabled-ext');
  });

  it('handles extension load failure gracefully', async () => {
    const errorSpy = vi.fn();
    const loaded = await loadExtensions({
      sources: [
        {
          id: 'fail-ext',
          load: async () => {
            throw new Error('load failed');
          },
        },
        { id: 'ok-ext', load: async () => ({ default: { id: 'ok-ext' } }) },
      ],
      context: {
        logger: { info: vi.fn(), warn: vi.fn(), error: errorSpy },
      },
    });

    expect(loaded).toHaveLength(1);
    expect(loaded[0].extension.id).toBe('ok-ext');
    expect(errorSpy).toHaveBeenCalled();
  });

  it('rejects cross-origin extension entries', async () => {
    const errorSpy = vi.fn();
    const loaded = await loadExtensions({
      sources: [{ id: 'remote-ext', entry: 'https://example.com/extension.js' }],
      context: {
        logger: { info: vi.fn(), warn: vi.fn(), error: errorSpy },
      },
    });

    expect(loaded).toHaveLength(0);
    expect(errorSpy).toHaveBeenCalledWith(
      expect.stringContaining(
        'Only same-origin paths are allowed: https://example.com/extension.js',
      ),
    );
  });

  it('accepts a same-origin absolute entry past URL validation', async () => {
    // HTMLScriptElement.src is always an absolute URL, so a server-injected
    // entry arrives in this shape and must not be rejected as "not relative".
    // The test env has no window, so getBaseOrigin() is http://localhost.
    // The entry then fails on the real network import (no such module in the
    // test env) — what this pins is that it fails THERE, not at validation.
    const errorSpy = vi.fn();
    const loaded = await loadExtensions({
      sources: [
        {
          id: 'absolute-ext',
          entry: 'http://localhost/extensions/absolute-ext/assets/index.js',
        },
      ],
      context: { logger: { info: vi.fn(), warn: vi.fn(), error: errorSpy } },
    });

    expect(loaded).toHaveLength(0);
    expect(errorSpy).toHaveBeenCalledTimes(1);
    const reported = String(errorSpy.mock.calls[0][0]);
    expect(reported).toContain(`Failed to load extension 'absolute-ext'`);
    expect(reported).not.toContain('paths are allowed');
  });

  it('loads .system.js entries through SystemJS to share host modules', async () => {
    const extension = { id: 'system-ext' };
    const systemImport = vi.fn(async () => ({ default: extension }));
    (globalThis as typeof globalThis & { System?: { import: typeof systemImport } }).System = {
      import: systemImport,
    };

    try {
      const loaded = await loadExtensions({
        sources: [{ id: 'system-ext', entry: '/extensions/system-ext/assets/index.system.js' }],
        context: {
          logger: { info: vi.fn(), warn: vi.fn(), error: vi.fn() },
        },
      });

      expect(loaded).toHaveLength(1);
      expect(loaded[0].extension.id).toBe('system-ext');
      expect(systemImport).toHaveBeenCalledWith(
        'http://localhost/extensions/system-ext/assets/index.system.js',
      );
    } finally {
      delete (globalThis as typeof globalThis & { System?: unknown }).System;
    }
  });

  it('fails clearly when SystemJS is missing for .system.js entries', async () => {
    const errorSpy = vi.fn();
    delete (globalThis as typeof globalThis & { System?: unknown }).System;

    const loaded = await loadExtensions({
      sources: [{ id: 'sys-no-runtime', entry: '/extensions/x/index.system.js' }],
      context: {
        logger: { info: vi.fn(), warn: vi.fn(), error: errorSpy },
      },
    });

    expect(loaded).toHaveLength(0);
    expect(errorSpy).toHaveBeenCalledWith(
      expect.stringContaining('SystemJS is required to load system-format extension entry'),
    );
  });

  it('resolves extension from mod.extension field', async () => {
    const extension: ShellExtension = { id: 'ext-field' };
    const loaded = await loadExtensions({
      sources: [{ id: 'ext-field', load: async () => ({ extension }) }],
      context: {
        logger: { info: vi.fn(), warn: vi.fn(), error: vi.fn() },
      },
    });

    expect(loaded).toHaveLength(1);
    expect(loaded[0].extension.id).toBe('ext-field');
  });

  it('resolves extension from mod.getExtension function', async () => {
    const extension: ShellExtension = { id: 'getter-ext' };
    const loaded = await loadExtensions({
      sources: [{ id: 'getter-ext', load: async () => ({ getExtension: () => extension }) }],
      context: {
        logger: { info: vi.fn(), warn: vi.fn(), error: vi.fn() },
      },
    });

    expect(loaded).toHaveLength(1);
    expect(loaded[0].extension.id).toBe('getter-ext');
  });

  it('logs error when module has no valid export', async () => {
    const errorSpy = vi.fn();
    const loaded = await loadExtensions({
      sources: [{ id: 'empty-mod', load: async () => ({}) }],
      context: {
        logger: { info: vi.fn(), warn: vi.fn(), error: errorSpy },
      },
    });

    expect(loaded).toHaveLength(0);
    expect(errorSpy).toHaveBeenCalledWith(expect.stringContaining('empty-mod'));
  });

  it('calls extension.setup with context', async () => {
    const setup = vi.fn(async () => {});
    const loaded = await loadExtensions({
      sources: [{ id: 'setup-ext', load: async () => ({ default: { id: 'setup-ext', setup } }) }],
      context: {
        logger: { info: vi.fn(), warn: vi.fn(), error: vi.fn() },
      },
    });

    expect(loaded).toHaveLength(1);
    expect(setup).toHaveBeenCalledTimes(1);
    expect(setup).toHaveBeenCalledWith(expect.objectContaining({ logger: expect.any(Object) }));
  });

  it('sorts extensions by order', async () => {
    const loaded = await loadExtensions({
      sources: [
        { id: 'c', load: async () => ({ default: { id: 'c', order: 10 } }) },
        { id: 'a', load: async () => ({ default: { id: 'a', order: 1 } }) },
        { id: 'b', load: async () => ({ default: { id: 'b', order: 5 } }) },
      ],
      context: {
        logger: { info: vi.fn(), warn: vi.fn(), error: vi.fn() },
      },
    });

    expect(loaded.map((e) => e.extension.id)).toEqual(['a', 'b', 'c']);
  });

  it('handles non-Error thrown from load', async () => {
    const errorSpy = vi.fn();
    const loaded = await loadExtensions({
      sources: [
        {
          id: 'string-error',
          load: async () => {
            throw 'string error';
          },
        },
      ],
      context: {
        logger: { info: vi.fn(), warn: vi.fn(), error: errorSpy },
      },
    });

    expect(loaded).toHaveLength(0);
    expect(errorSpy).toHaveBeenCalledWith(expect.stringContaining('Unknown extension load error'));
  });

  it('normalizes extension that exports object without id', async () => {
    const errorSpy = vi.fn();
    const loaded = await loadExtensions({
      sources: [{ id: 'no-id', load: async () => ({ default: { name: 'missing id' } }) as any }],
      context: {
        logger: { info: vi.fn(), warn: vi.fn(), error: errorSpy },
      },
    });

    expect(loaded).toHaveLength(0);
    expect(errorSpy).toHaveBeenCalledWith(
      expect.stringContaining('must export a valid ShellExtension contract'),
    );
  });

  it('resolves extension from async getExtension', async () => {
    const extension: ShellExtension = { id: 'async-getter' };
    const loaded = await loadExtensions({
      sources: [
        { id: 'async-getter', load: async () => ({ getExtension: async () => extension }) },
      ],
      context: {
        logger: { info: vi.fn(), warn: vi.fn(), error: vi.fn() },
      },
    });

    expect(loaded).toHaveLength(1);
    expect(loaded[0].extension.id).toBe('async-getter');
  });

  it('times out stuck extension loads without blocking later sources forever', async () => {
    vi.useFakeTimers();
    const errorSpy = vi.fn();

    const loadPromise = loadExtensions({
      sources: [
        { id: 'stuck', load: async () => new Promise(() => undefined) },
        { id: 'ok-ext', load: async () => ({ default: { id: 'ok-ext' } }) },
      ],
      context: {
        logger: { info: vi.fn(), warn: vi.fn(), error: errorSpy },
      },
    });

    await vi.advanceTimersByTimeAsync(DEFAULT_EXTENSION_TIMEOUT_MS + 1);
    const loaded = await loadPromise;

    expect(loaded).toHaveLength(1);
    expect(loaded[0].extension.id).toBe('ok-ext');
    expect(errorSpy).toHaveBeenCalledWith(expect.stringContaining('load timed out'));
    vi.useRealTimers();
  });

  it('rejects invalid supportedLanguages contract', async () => {
    const errorSpy = vi.fn();
    const loaded = await loadExtensions({
      sources: [
        {
          id: 'bad-languages',
          load: async () => ({
            default: { id: 'bad-languages', supportedLanguages: [{}] } as never,
          }),
        },
      ],
      context: {
        logger: { info: vi.fn(), warn: vi.fn(), error: errorSpy },
      },
    });

    expect(loaded).toHaveLength(0);
    expect(errorSpy).toHaveBeenCalledWith(expect.stringContaining('valid ShellExtension contract'));
  });

  it.each([
    ['styles', { styles: {} }],
    ['builtinPages', { builtinPages: {} }],
    ['pageTransformers', { pageTransformers: {} }],
    ['i18nResources', { i18nResources: {} }],
    ['userMenuItems', { userMenuItems: {} }],
    ['profiles', { profiles: 'mobile' }],
    ['order', { order: 'first' }],
    ['themes', { themes: {} }],
    ['languages', { languages: {} }],
    ['i18n', { i18n: { baseUrl: 42 } }],
  ])(
    'rejects malformed %s config at load time so bootstrap cannot crash later',
    async (_field, malformed) => {
      const errorSpy = vi.fn();
      const loaded = await loadExtensions({
        sources: [
          {
            id: 'bad-ext',
            load: async () => ({ default: { id: 'bad-ext', ...malformed } as never }),
          },
          { id: 'ok-ext', load: async () => ({ default: { id: 'ok-ext' } }) },
        ],
        context: {
          logger: { info: vi.fn(), warn: vi.fn(), error: errorSpy },
        },
      });

      expect(loaded.map((item) => item.extension.id)).toEqual(['ok-ext']);
      expect(errorSpy).toHaveBeenCalledWith(
        expect.stringContaining("Failed to load extension 'bad-ext'"),
      );
    },
  );

  it('skips an extension whose setup() throws without dropping later extensions', async () => {
    const errorSpy = vi.fn();
    const loaded = await loadExtensions({
      sources: [
        {
          id: 'boom',
          load: async () => ({
            default: {
              id: 'boom',
              setup: () => {
                throw new Error('setup boom');
              },
            },
          }),
        },
        { id: 'ok-ext', load: async () => ({ default: { id: 'ok-ext' } }) },
      ],
      context: {
        logger: { info: vi.fn(), warn: vi.fn(), error: errorSpy },
      },
    });

    expect(loaded.map((item) => item.extension.id)).toEqual(['ok-ext']);
    expect(errorSpy).toHaveBeenCalledWith(expect.stringContaining('setup boom'));
  });

  it('logs when a module exposes no resolvable extension export', async () => {
    const errorSpy = vi.fn();
    const loaded = await loadExtensions({
      sources: [{ id: 'empty', load: async () => ({}) }],
      context: {
        logger: { info: vi.fn(), warn: vi.fn(), error: errorSpy },
      },
    });

    expect(loaded).toHaveLength(0);
    expect(errorSpy).toHaveBeenCalledWith(expect.stringContaining('valid ShellExtension contract'));
  });
});
