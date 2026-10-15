// @vitest-environment happy-dom
import { beforeEach, describe, expect, it, vi } from 'vitest';

const registerLanguagesMock = vi.fn();
const resetLanguagesMock = vi.fn();
const setDefaultLanguageMock = vi.fn();
const registerThemesMock = vi.fn();
const registerHostSharedModulesMock = vi.fn();
const registerBaseSharedModulesMock = vi.fn();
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

  it('isolates a failing extension so later extensions still apply', async () => {
    const errorSpy = vi.spyOn(console, 'error').mockImplementation(() => undefined);
    registerThemesMock.mockImplementationOnce(() => {
      throw new Error('theme registration failed');
    });

    const { loadExtensions } = await import('@nop-chaos/extension-host');
    vi.mocked(loadExtensions).mockResolvedValue([
      {
        source: { id: 'broken', load: async () => ({}) },
        extension: {
          id: 'broken',
          themes: [{ id: 'broken-theme', labelKey: 'theme.broken' }],
        },
      },
      {
        source: { id: 'healthy', load: async () => ({}) },
        extension: {
          id: 'healthy',
          supportedLanguages: [{ code: 'fr-FR', labelKey: 'settings.languageOptions.frFR' }],
        },
      },
    ]);

    const { bootstrapExtensions } = await import('./bootstrap');

    // A single extension failing to apply must not reject host startup.
    await expect(bootstrapExtensions()).resolves.toBeDefined();

    expect(errorSpy).toHaveBeenCalledWith(
      expect.stringContaining("Failed to apply extension 'broken'"),
    );
    expect(registerLanguagesMock).toHaveBeenCalledWith([
      { code: 'fr-FR', labelKey: 'settings.languageOptions.frFR' },
    ]);
    expect(setLoadedExtensionsMock).toHaveBeenCalled();

    errorSpy.mockRestore();
  });

  it('reuses the completed bootstrap result on subsequent calls', async () => {
    const { loadExtensions } = await import('@nop-chaos/extension-host');
    vi.mocked(loadExtensions).mockResolvedValue([
      {
        source: { id: 'one', load: async () => ({}) },
        extension: {
          id: 'one',
          supportedLanguages: [{ code: 'fr-FR', labelKey: 'settings.languageOptions.frFR' }],
        },
      },
    ]);

    const { bootstrapExtensions } = await import('./bootstrap');

    await bootstrapExtensions();
    await bootstrapExtensions();

    // A successful bootstrap is memoized: the second call must not re-run the
    // pipeline (which would re-register languages / pages / transformers).
    expect(loadExtensions).toHaveBeenCalledTimes(1);
    expect(resetLanguagesMock).toHaveBeenCalledTimes(1);
    expect(registerLanguagesMock).toHaveBeenCalledTimes(1);
  });
});
