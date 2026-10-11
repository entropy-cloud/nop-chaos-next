// @vitest-environment happy-dom
import { beforeEach, describe, expect, it, vi } from 'vitest';

const registerLanguagesMock = vi.fn();
const resetLanguagesMock = vi.fn();
const setDefaultLanguageMock = vi.fn();
const registerThemesMock = vi.fn();
const registerHostSharedModulesMock = vi.fn();
const registerBaseSharedModulesMock = vi.fn();
const ensureFluxSharedModuleMock = vi.fn();
const registerBuiltinPagesMock = vi.fn();
const setLoadedExtensionsMock = vi.fn();
const setShellRuntimeConfigMock = vi.fn();

vi.mock('../config/i18n/languages', () => ({
  registerLanguages: (...args: unknown[]) => registerLanguagesMock(...args),
  resetLanguages: () => resetLanguagesMock(),
  setDefaultLanguage: (...args: unknown[]) => setDefaultLanguageMock(...args),
}));

vi.mock('../config/themeRegistry', () => ({
  registerThemes: (...args: unknown[]) => registerThemesMock(...args),
}));

vi.mock('../plugins/sharedModules', () => ({
  registerHostSharedModules: () => registerHostSharedModulesMock(),
  registerBaseSharedModules: () => registerBaseSharedModulesMock(),
  ensureFluxSharedModule: () => ensureFluxSharedModuleMock(),
}));

vi.mock('../router/pageRegistry', () => ({
  registerBuiltinPages: (...args: unknown[]) => registerBuiltinPagesMock(...args),
}));

vi.mock('@nop-chaos/extension-host', () => ({
  loadExtensions: vi.fn(),
  resolveShellRuntimeConfig: vi.fn(() => ({
    branding: { name: 'Test', shortName: 'T', documentTitle: 'Test' },
    loginUi: { features: [] },
    shell: {},
    systemPages: {},
  })),
  setLoadedExtensions: (...args: unknown[]) => setLoadedExtensionsMock(...args),
  setShellRuntimeConfig: (...args: unknown[]) => setShellRuntimeConfigMock(...args),
}));

vi.mock('../config/i18n', () => ({
  default: { addResourceBundle: vi.fn() },
  initializeI18n: vi.fn(async () => undefined),
}));

vi.mock('../services/http', () => ({
  mainHttpClient: { request: vi.fn() },
}));

vi.mock('./config', () => ({
  getExtensionSources: () => [{ id: 'extension-a', load: async () => ({}) }],
}));

describe('bootstrapExtensions extension contract', () => {
  beforeEach(() => {
    vi.resetModules();
    registerLanguagesMock.mockReset();
    resetLanguagesMock.mockReset();
    setDefaultLanguageMock.mockReset();
    registerThemesMock.mockReset();
    registerHostSharedModulesMock.mockReset();
    registerBaseSharedModulesMock.mockReset();
    ensureFluxSharedModuleMock.mockReset();
    registerBuiltinPagesMock.mockReset();
    setLoadedExtensionsMock.mockReset();
    setShellRuntimeConfigMock.mockReset();
  });

  it('merges supported languages during bootstrap', async () => {
    const { loadExtensions } = await import('@nop-chaos/extension-host');
    vi.mocked(loadExtensions).mockResolvedValue([
      {
        source: { id: 'one', load: async () => ({}) },
        extension: {
          id: 'one',
          supportedLanguages: [{ code: 'fr-FR', labelKey: 'settings.languageOptions.frFR' }],
        },
      },
      {
        source: { id: 'two', load: async () => ({}) },
        extension: {
          id: 'two',
          supportedLanguages: [{ code: 'ja-JP', labelKey: 'settings.languageOptions.ja' }],
        },
      },
    ]);

    const { bootstrapExtensions } = await import('./bootstrap');
    await bootstrapExtensions();

    expect(resetLanguagesMock).toHaveBeenCalledTimes(1);
    expect(registerLanguagesMock).toHaveBeenCalledWith([
      { code: 'fr-FR', labelKey: 'settings.languageOptions.frFR' },
    ]);
    expect(registerLanguagesMock).toHaveBeenCalledWith([
      { code: 'ja-JP', labelKey: 'settings.languageOptions.ja' },
    ]);

    // 远程代码可能在模块求值期 import '@nop-chaos/flux'——flux 异步注册
    // 必须先于 loadExtensions 完成
    expect(ensureFluxSharedModuleMock).toHaveBeenCalledTimes(1);
    expect(ensureFluxSharedModuleMock.mock.invocationCallOrder[0]).toBeLessThan(
      vi.mocked(loadExtensions).mock.invocationCallOrder[0],
    );
  });

  it('does not re-inject stylesheets already pre-rendered by the server', async () => {
    const preInjectedHref = `${window.location.origin}/extension/server-injected/assets/style.css`;

    const link = document.createElement('link');
    link.rel = 'stylesheet';
    link.href = preInjectedHref;
    document.head.append(link);

    const { loadExtensions } = await import('@nop-chaos/extension-host');
    vi.mocked(loadExtensions).mockResolvedValue([
      {
        source: {
          id: 'server-injected',
          entry: `${window.location.origin}/extension/server-injected/assets/index.js`,
          styleAssets: [preInjectedHref],
        },
        extension: {
          id: 'server-injected',
          styles: [{ id: 'main', href: preInjectedHref }],
        },
      },
    ]);

    const { bootstrapExtensions } = await import('./bootstrap');
    await bootstrapExtensions();

    const appended = document.head.querySelectorAll('link[data-extension-style]');
    const reInjected = Array.from(appended).filter(
      (node) => (node as HTMLLinkElement).href === preInjectedHref,
    );
    expect(reInjected).toHaveLength(0);
  });
});
