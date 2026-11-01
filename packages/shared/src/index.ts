export { appIconNames } from './types/icon';
export type { AppIconName } from './types/icon';
export { isAppIconName, normalizeAppIconName } from './types/icon';

export type { ExtensionBuiltinPageComponent } from './types/extension';
export type {
  ExtensionBuiltinPage,
  ExtensionLanguage,
  ExtensionI18nResource,
  ExtensionI18nConfig,
  ExtensionTheme,
  ExtensionStyleAsset,
  ExtensionAppConfig,
  ExtensionBrandingConfig,
  ExtensionLoginUiFeature,
  ExtensionLoginUiConfig,
  ExtensionLoginUiFooterLink,
  ExtensionShellConfig,
  ExtensionDeltaOverride,
  ShellChromeMode,
  ShellProfileOverride,
  ExtensionUserMenuItem,
  ExtensionSystemPagesConfig,
  TokenStorageType,
  ExtensionAuthConfig,
  ExtensionModule,
  ExtensionEntrySource,
  ExtensionLoaderSource,
  ExtensionSource,
  ExtensionLogger,
  ExtensionSetupContext,
  ShellExtension,
  LoadedExtension,
  LoadExtensionsOptions,
  ExtensionManifest,
} from './types/extension';

export type {
  PageTransformerContext,
  PageTransformFn,
  PageTransformerRegistration,
} from './types/pageTransformer';

export type { MenuItem, MenuResponse, MenuTabSpec } from './types/menu';

export type { PluginManifest } from './types/plugin';

export type { AppTab } from './types/tab';

export type { DisplayMode, ThemeId } from './types/theme';
export type { ThemeConfig } from './types/theme';
export { normalizeThemeId } from './types/theme';

export type { User, AuthTokens, AuthState, AuthBootstrapStatus, AuthSession } from './types/user';

export type { AuthRuntimeConfig } from './auth/config';
export { getAuthConfig, setAuthConfig, resetAuthConfig } from './auth/config';

export type { TokenStorage, RefreshTokenResponse, RefreshTokenFetcher } from './auth/tokenManager';
export {
  resetTokenStorage,
  setRefreshTokenFetcher,
  getAccessToken,
  getRefreshToken,
  setTokens,
  clearTokens,
  getValidToken,
} from './auth/tokenManager';

export { createHttpClient } from './http/client';

export type { ApiPayload } from './http/payload';
export { isApiPayload, unwrapApiPayload } from './http/payload';

export type { HttpRuntime, HttpRequestOptions, HttpResponse } from './http/types';

export {
  getBaseOrigin,
  isAbsoluteUrl,
  isRelativeOrRootPath,
  resolveSameOriginPath,
} from './http/url';

export { validateMenuResponse } from './utils/menuConfig';

export {
  HOST_API_VERSION,
  compareApiVersions,
  isApiVersion,
  satisfiesMinApiVersion,
} from './version';

export { SHARED_MODULE_NAMES } from './plugins/sharedModuleNames';

export {
  matchMenuPath,
  flattenMenus,
  findMenuItemByPath,
  collectBreadcrumbTrail,
  filterMenusByRoles,
  hasPlatformAdminRole,
  PLATFORM_ADMIN_ROLES,
  sortMenus,
} from './utils/menu';
