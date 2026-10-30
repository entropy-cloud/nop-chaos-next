import { beforeEach, describe, expect, it } from 'vitest';
import type { LoadedExtension, ExtensionSource, MenuItem } from '@nop-chaos/shared';
import {
  resolveShellRuntimeConfig,
  setLoadedExtensions,
  getLoadedExtensions,
  mergeExtensionMenus,
  resolveExtensionUserMenuItems,
  hasMenuOverride,
  setShellRuntimeConfig,
  getShellRuntimeConfig,
  getExtensionDefaultHomePath,
  getSystemPageComponentId,
} from './runtime';

function makeSource(id: string): ExtensionSource {
  return { id, load: async () => ({ default: { id } }) };
}

function makeMenuItem(overrides: Partial<MenuItem> & { id: string; path: string }): MenuItem {
  return {
    title: overrides.id,
    pageType: 'builtin',
    componentId: overrides.id,
    icon: 'file',
    ...overrides,
  };
}

describe('extension-host runtime', () => {
  beforeEach(() => {
    setLoadedExtensions([]);
  });

  it('manages loaded extensions lifecycle', () => {
    const ext: LoadedExtension = { source: makeSource('test'), extension: { id: 'test' } };
    setLoadedExtensions([ext]);
    expect(getLoadedExtensions()).toHaveLength(1);

    setLoadedExtensions([]);
    expect(getLoadedExtensions()).toHaveLength(0);
  });

  it('resolves shell runtime config from extensions', () => {
    const loaded: LoadedExtension[] = [
      {
        source: makeSource('test'),
        extension: {
          id: 'test',
          branding: { name: 'Custom App', documentTitle: 'Custom' },
        },
      },
    ];

    const config = resolveShellRuntimeConfig(loaded);
    expect(config.branding.name).toBe('Custom App');
    expect(config.branding.documentTitle).toBe('Custom');
  });

  it('keeps backend menus unchanged instead of merging extension menus', () => {
    setLoadedExtensions([
      {
        source: makeSource('test'),
        extension: {
          id: 'test',
          menus: [makeMenuItem({ id: 'ext-page', path: '/ext', title: 'Ext' })],
        },
      },
    ]);

    const result = mergeExtensionMenus({
      home: '/',
      items: [makeMenuItem({ id: 'home', path: '/home', title: 'Home' })],
    });
    expect(result.items).toHaveLength(1);
    expect(result.items[0].id).toBe('home');
    expect(hasMenuOverride()).toBe(false);
  });

  it('ignores deprecated menu override for backend-owned menus', () => {
    setLoadedExtensions([
      {
        source: makeSource('test'),
        extension: {
          id: 'test',
          overrideMenus: true,
          menus: [makeMenuItem({ id: 'ext-only', path: '/ext', title: 'Ext' })],
        },
      },
    ]);

    const result = mergeExtensionMenus({
      home: '/',
      items: [makeMenuItem({ id: 'home', path: '/home', title: 'Home' })],
    });
    expect(result.items).toHaveLength(1);
    expect(result.items[0].id).toBe('home');
    expect(hasMenuOverride()).toBe(false);
  });

  it('resolves shell runtime config with legacy app fields', () => {
    const loaded: LoadedExtension[] = [
      {
        source: makeSource('legacy'),
        extension: {
          id: 'legacy',
          app: {
            name: 'Legacy App',
            shortName: 'Legacy',
            logoUrl: '/logo.png',
            defaultHomePath: '/legacy-home',
          },
        },
      },
    ];

    const config = resolveShellRuntimeConfig(loaded);
    expect(config.branding.name).toBe('Legacy App');
    expect(config.branding.shortName).toBe('Legacy');
    expect(config.branding.logoUrl).toBe('/logo.png');
    expect(config.branding.documentTitle).toBe('Legacy App');
    expect(config.shell.defaultHomePath).toBe('/legacy-home');
  });

  it('resolves shell runtime config with loginUi override', () => {
    const loaded: LoadedExtension[] = [
      {
        source: makeSource('login'),
        extension: {
          id: 'login',
          loginUi: {
            heroTitleKey: 'custom.hero',
            cardTitleKey: 'custom.card',
            features: [{ titleKey: 'f1', descriptionKey: 'd1' }],
          },
        },
      },
    ];

    const config = resolveShellRuntimeConfig(loaded);
    expect(config.loginUi.heroTitleKey).toBe('custom.hero');
    expect(config.loginUi.cardTitleKey).toBe('custom.card');
    expect(config.loginUi.features).toHaveLength(1);
  });

  it('resolves shell runtime config with shell settings', () => {
    const loaded: LoadedExtension[] = [
      {
        source: makeSource('shell-ext'),
        extension: {
          id: 'shell-ext',
          shell: {
            defaultHomePath: '/dashboard',
            helpUrl: '/help',
            aboutUrl: '/about',
            sidebarWidthRem: 15,
            sidebarCollapsedWidthRem: 4.5,
          },
        },
      },
    ];

    const config = resolveShellRuntimeConfig(loaded);
    expect(config.shell.defaultHomePath).toBe('/dashboard');
    expect(config.shell.helpUrl).toBe('/help');
    expect(config.shell.aboutUrl).toBe('/about');
    expect(config.shell.sidebarWidthRem).toBe(15);
    expect(config.shell.sidebarCollapsedWidthRem).toBe(4.5);
  });

  it('does not leak the extension-source profile-override field into the resolved shell config', () => {
    const loaded: LoadedExtension[] = [
      {
        source: makeSource('profiles-ext'),
        extension: {
          id: 'profiles-ext',
          profiles: ['web'],
          shell: {
            defaultHomePath: '/dashboard',
            profiles: { web: { siteId: 'web', chromeMode: 'full' } },
          },
        },
      },
    ];

    const config = resolveShellRuntimeConfig(loaded);
    expect(config.shell).toEqual({ defaultHomePath: '/dashboard' });
    expect('profiles' in config.shell).toBe(false);
  });

  it('resolves shell runtime config with systemPages', () => {
    const loaded: LoadedExtension[] = [
      {
        source: makeSource('pages'),
        extension: {
          id: 'pages',
          systemPages: { login: 'CustomLogin', forbidden: 'CustomForbidden' },
        },
      },
    ];

    const config = resolveShellRuntimeConfig(loaded);
    expect(config.systemPages.login).toBe('CustomLogin');
    expect(config.systemPages.forbidden).toBe('CustomForbidden');
  });

  it('resolves config sorted by extension order', () => {
    const loaded: LoadedExtension[] = [
      {
        source: makeSource('second'),
        extension: { id: 'second', order: 10, branding: { name: 'Second' } },
      },
      {
        source: makeSource('first'),
        extension: { id: 'first', order: 1, branding: { name: 'First' } },
      },
    ];

    const config = resolveShellRuntimeConfig(loaded);
    expect(config.branding.name).toBe('Second');
  });

  it('setShellRuntimeConfig and getShellRuntimeConfig round-trip', () => {
    const config = {
      branding: { name: 'Test', shortName: 'T', documentTitle: 'Test' },
      loginUi: { features: [{ titleKey: 'a', descriptionKey: 'b' }] },
      shell: { defaultHomePath: '/test' },
      systemPages: { login: 'TestLogin' },
    };

    setShellRuntimeConfig(config as any);
    const result = getShellRuntimeConfig();
    expect(result.branding.name).toBe('Test');
    expect(result.shell.defaultHomePath).toBe('/test');
    expect(result.systemPages.login).toBe('TestLogin');
  });

  it('getExtensionDefaultHomePath returns shell defaultHomePath', () => {
    setShellRuntimeConfig({
      branding: { name: 'T', shortName: 'T', documentTitle: 'T' },
      loginUi: { features: [] },
      shell: { defaultHomePath: '/custom-home' },
      systemPages: {},
    } as any);

    expect(getExtensionDefaultHomePath()).toBe('/custom-home');
  });

  it('getSystemPageComponentId returns page component id', () => {
    setShellRuntimeConfig({
      branding: { name: 'T', shortName: 'T', documentTitle: 'T' },
      loginUi: { features: [] },
      shell: {},
      systemPages: { notFound: 'NotFoundPage', serverError: 'ServerErrorPage' },
    } as any);

    expect(getSystemPageComponentId('notFound')).toBe('NotFoundPage');
    expect(getSystemPageComponentId('serverError')).toBe('ServerErrorPage');
    expect(getSystemPageComponentId('dashboard')).toBeUndefined();
  });

  it('does not append extension menus by default', () => {
    setLoadedExtensions([
      {
        source: makeSource('append'),
        extension: {
          id: 'append',
          menus: [makeMenuItem({ id: 'new', path: '/new', title: 'New' })],
        },
      },
    ]);

    const result = mergeExtensionMenus({
      home: '/orig',
      items: [makeMenuItem({ id: 'orig', path: '/orig', title: 'Orig' })],
    });

    expect(result.items).toHaveLength(1);
    expect(result.home).toBe('/orig');
  });

  it('does not set home from extension menus', () => {
    setLoadedExtensions([
      {
        source: makeSource('append'),
        extension: {
          id: 'append',
          menus: [makeMenuItem({ id: 'new', path: '/new', title: 'New' })],
        },
      },
    ]);

    const result = mergeExtensionMenus({
      home: undefined as any,
      items: [makeMenuItem({ id: 'orig', path: '/orig', title: 'Orig' })],
    });

    expect(result.home).toBeUndefined();
  });

  it('skips extensions with empty menus array', () => {
    setLoadedExtensions([
      {
        source: makeSource('empty'),
        extension: { id: 'empty', menus: [] },
      },
    ]);

    const result = mergeExtensionMenus({
      home: '/',
      items: [makeMenuItem({ id: 'home', path: '/home', title: 'Home' })],
    });

    expect(result.items).toHaveLength(1);
  });

  it('does not replace backend menus when overrideMenus is set', () => {
    setLoadedExtensions([
      {
        source: makeSource('override'),
        extension: {
          id: 'override',
          overrideMenus: true,
          menus: [
            makeMenuItem({ id: 'ov1', path: '/ov1', title: 'OV1' }),
            makeMenuItem({ id: 'ov2', path: '/ov2', title: 'OV2' }),
          ],
        },
      },
    ]);

    const result = mergeExtensionMenus({
      home: '/old',
      items: [makeMenuItem({ id: 'old', path: '/old', title: 'Old' })],
    });

    expect(result.items).toHaveLength(1);
    expect(result.items[0].id).toBe('old');
    expect(result.home).toBe('/old');
  });

  it('applies extension user menu delta by id', () => {
    setLoadedExtensions([
      {
        source: makeSource('first'),
        extension: {
          id: 'first',
          userMenuItems: [
            { id: 'theme', title: 'Theme Settings', path: '/settings/theme' },
            { id: 'help', override: 'remove' },
          ],
        },
      },
      {
        source: makeSource('second'),
        extension: {
          id: 'second',
          order: 10,
          userMenuItems: [
            { id: 'theme', title: 'Visual Theme', override: 'replace', href: '/docs/theme' },
          ],
        },
      },
    ]);

    const result = resolveExtensionUserMenuItems([
      { id: 'settings', title: 'Settings', path: '/settings' },
      { id: 'help', title: 'Help', path: '/help' },
    ]);

    expect(result.map((item) => item.id)).toEqual(['settings', 'theme']);
    const themeItem = result.find((item) => item.id === 'theme');
    expect(themeItem).toMatchObject({
      title: 'Visual Theme',
      href: '/docs/theme',
    });
    expect(themeItem).not.toHaveProperty('path');
  });

  it('mergeExtensionMenus handles extensions without menus', () => {
    setLoadedExtensions([
      {
        source: makeSource('no-menu'),
        extension: { id: 'no-menu' },
      },
    ]);

    const result = mergeExtensionMenus({
      home: '/',
      items: [makeMenuItem({ id: 'home', path: '/home', title: 'Home' })],
    });

    expect(result.items).toHaveLength(1);
  });

  it('returns default config when no extensions provided', () => {
    const config = resolveShellRuntimeConfig([]);
    // mall 缺省品牌化（用户指令：第一个 mobile 应用直接改缺省）
    expect(config.branding.name).toBe('mall 优选');
    expect(config.loginUi.features).toHaveLength(3);
    // mall 缺省注册/找回入口（F6 认证闭环）
    expect(config.loginUi.footerLinks).toEqual([
      { label: '新用户注册', to: '/auth/register' },
      { label: '忘记密码', to: '/auth/forgot' },
    ]);
  });
});
