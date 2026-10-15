import { resetTokenStorage, setAuthConfig } from '@nop-chaos/shared';
import type { ExtensionLogger, LoadedExtension } from '@nop-chaos/shared';
import { HOST_API_VERSION, satisfiesMinApiVersion } from '@nop-chaos/shared';
import {
  loadExtensions,
  registerPageTransformer,
  resolveShellRuntimeConfig,
  setLoadedExtensions,
  setShellRuntimeConfig,
} from '@nop-chaos/extension-host';
import i18n, { initializeI18n } from '../config/i18n';
import { registerLanguages, resetLanguages, setDefaultLanguage } from '../config/i18n/languages';
import { getShellProfile, applyExtensionProfileOverrides } from '../config/profile';
import { registerThemes } from '../config/themeRegistry';
import { registerBaseSharedModules } from '../plugins/sharedModules';
import { registerBuiltinPages } from '../router/pageRegistry';
import { mainHttpClient } from '../services/http';
import { getExtensionSources } from './config';

const logger: ExtensionLogger = {
  info: (message) => console.info(message),
  warn: (message) => console.warn(message),
  error: (message) => console.error(message),
};

let bootstrapPromise: Promise<LoadedExtension[]> | null = null;

function ensureStylesheet(id: string, href: string) {
  // Never interpolate `id` into a CSS selector: an id containing a quote would
  // produce an invalid selector and make `querySelector` throw, aborting bootstrap.
  const existingLinks = document.querySelectorAll('link[data-extension-style]');

  for (const node of Array.from(existingLinks)) {
    if ((node as HTMLElement).dataset?.extensionStyle === id) {
      return;
    }
  }

  const link = document.createElement('link');
  link.rel = 'stylesheet';
  link.href = href;
  link.dataset.extensionStyle = id;
  document.head.append(link);
}

function ensureLinkElement(rel: string) {
  const selector = `link[rel='${rel}']`;
  const existing = document.querySelector(selector);

  if (existing && typeof existing === 'object' && 'href' in existing && 'rel' in existing) {
    return existing;
  }

  const link = document.createElement('link');
  link.rel = rel;
  document.head.append(link);
  return link;
}

function normalizeStylesheetHref(href: string): string {
  if (typeof URL === 'undefined' || typeof document === 'undefined') {
    return href;
  }

  try {
    const base =
      document.baseURI && document.baseURI.length > 0
        ? document.baseURI
        : typeof location !== 'undefined'
          ? location.href
          : 'about:blank';
    return new URL(href, base).href;
  } catch {
    return href;
  }
}

function collectPreInjectedStyleHrefs(source: { styleAssets?: string[] }): Set<string> {
  const hrefs = source.styleAssets;
  if (!hrefs || hrefs.length === 0) {
    return new Set();
  }

  return new Set(hrefs.map((href) => normalizeStylesheetHref(href)));
}

function applyDocumentBranding(loaded: LoadedExtension[]) {
  if (typeof document === 'undefined') {
    return;
  }

  const runtimeConfig = resolveShellRuntimeConfig(loaded);
  setShellRuntimeConfig(runtimeConfig);
  document.title = runtimeConfig.branding.documentTitle;

  if (runtimeConfig.branding.faviconUrl) {
    ensureLinkElement('icon').href = runtimeConfig.branding.faviconUrl;
  }
}

/**
 * Runtime hook for extension developers: `window.__NOP_HOST_API_VERSION__`
 * exposes the host API contract version (see `HOST_API_VERSION`) so
 * extensions and tooling can verify compatibility without host source.
 */
export const HOST_API_VERSION_GLOBAL = '__NOP_HOST_API_VERSION__';

function exposeHostApiVersion(): void {
  (globalThis as typeof globalThis & Record<string, unknown>)[HOST_API_VERSION_GLOBAL] =
    HOST_API_VERSION;
}

function verifyExtensionApiVersion(extension: { id: string; minHostApiVersion?: string }): void {
  if (!extension.minHostApiVersion) {
    return;
  }

  if (!satisfiesMinApiVersion(HOST_API_VERSION, extension.minHostApiVersion)) {
    logger.warn(
      `[extensions] '${extension.id}' requires host API version >= ${extension.minHostApiVersion}, ` +
        `but this host provides ${HOST_API_VERSION}. The extension may not work correctly.`,
    );
  }
}

function applyExtensionDefinition(
  source: LoadedExtension['source'],
  extension: LoadedExtension['extension'],
) {
  verifyExtensionApiVersion(extension);

  if (extension.auth) {
    setAuthConfig(extension.auth);
    resetTokenStorage();
  }

  if (extension.app?.defaultLanguage) {
    setDefaultLanguage(extension.app.defaultLanguage);
  }

  if (extension.supportedLanguages) {
    registerLanguages(extension.supportedLanguages);
  } else if (extension.languages) {
    registerLanguages(extension.languages);
  }

  if (extension.themes) {
    registerThemes(
      extension.themes.map((theme) => ({
        id: theme.id,
        labelKey: theme.labelKey,
        descriptionKey: theme.descriptionKey,
      })),
    );

    for (const theme of extension.themes) {
      if (theme.cssHref) {
        ensureStylesheet(`theme:${theme.id}`, theme.cssHref);
      }
    }
  }

  const preInjectedStyleHrefs = collectPreInjectedStyleHrefs(source);

  for (const style of extension.styles ?? []) {
    if (style.scope === 'plugin') {
      logger.info(
        `Skip global injection for plugin-scoped style '${style.id}' from extension '${extension.id}'`,
      );
      continue;
    }

    if (preInjectedStyleHrefs.has(normalizeStylesheetHref(style.href))) {
      logger.info(
        `Skip re-injecting pre-rendered stylesheet '${style.href}' for extension '${extension.id}'`,
      );
      continue;
    }

    ensureStylesheet(`style:${style.id}`, style.href);
  }

  if (extension.builtinPages) {
    registerBuiltinPages(extension.builtinPages);
  }

  if (extension.pageTransformers) {
    for (const registration of extension.pageTransformers) {
      registerPageTransformer(registration);
    }
  }
}

function applyExtensionDefinitions(loaded: LoadedExtension[]) {
  resetLanguages();

  for (const { source, extension } of loaded) {
    // Fault isolation: one extension failing to apply must not abort host startup
    // or block the remaining extensions (see docs/design/extension-system.md §3.4).
    try {
      applyExtensionDefinition(source, extension);
    } catch (error) {
      const message = error instanceof Error ? error.message : 'Unknown error';
      logger.error(`Failed to apply extension '${extension.id}': ${message}`);
    }
  }
}

function applyExtensionI18nResources(loaded: LoadedExtension[]) {
  for (const { extension } of loaded) {
    try {
      for (const resource of extension.i18nResources ?? []) {
        i18n.addResourceBundle(
          resource.lng,
          resource.ns ?? 'translation',
          resource.resource,
          true,
          true,
        );
      }
    } catch (error) {
      const message = error instanceof Error ? error.message : 'Unknown error';
      logger.warn(`Failed to apply i18n resources for extension '${extension.id}': ${message}`);
    }
  }
}

/**
 * Resolve an extension i18n base URL, enforcing same-origin (like the `entry`
 * contract) and normalizing any trailing slash so the `${base}/{lng}/...` join
 * never produces a double slash.
 */
function resolveSameOriginI18nBaseUrl(baseUrl: string): string {
  const normalized = baseUrl.replace(/\/+$/, '');
  const currentLocation = typeof location === 'undefined' ? undefined : location;

  if (
    !currentLocation ||
    typeof currentLocation.origin !== 'string' ||
    typeof currentLocation.href !== 'string'
  ) {
    return normalized;
  }

  const resolved = new URL(normalized, currentLocation.href);

  if (resolved.origin !== currentLocation.origin) {
    throw new Error(`Only same-origin i18n base URLs are allowed: ${baseUrl}`);
  }

  return resolved.href.replace(/\/+$/, '');
}

export async function loadExtensionI18nFromBaseUrl(loaded: LoadedExtension[]) {
  for (const { extension } of loaded) {
    if (!extension.i18n) {
      continue;
    }

    const { baseUrl, languages } = extension.i18n;

    let resolvedBaseUrl: string;
    try {
      resolvedBaseUrl = resolveSameOriginI18nBaseUrl(baseUrl);
    } catch (error) {
      const message = error instanceof Error ? error.message : 'Unknown error';
      logger.warn(`Skipping i18n for extension '${extension.id}': ${message}`);
      continue;
    }

    await Promise.all(
      languages.map(async (lng) => {
        try {
          const url = `${resolvedBaseUrl}/${lng}/translation.json`;
          const response = await mainHttpClient.request<Record<string, unknown>>({
            url,
            withAuth: false,
          });

          if (response.status < 200 || response.status >= 300) {
            logger.warn(
              `Failed to load i18n for ${extension.id} language ${lng}: ${response.status}`,
            );
            return;
          }

          if (
            typeof response.data !== 'object' ||
            response.data === null ||
            Array.isArray(response.data)
          ) {
            logger.warn(`Invalid i18n payload for ${extension.id} language ${lng}`);
            return;
          }

          i18n.addResourceBundle(lng, 'translation', response.data, true, true);
        } catch (error) {
          const message = error instanceof Error ? error.message : 'Unknown error';
          logger.warn(`Failed to load i18n for ${extension.id} language ${lng}: ${message}`);
        }
      }),
    );
  }
}

/**
 * Test / HMR support: clears the memoized bootstrap result so a later
 * `bootstrapExtensions()` call re-runs the full pipeline. The production startup
 * path calls `bootstrapExtensions()` exactly once, so this is not used at runtime.
 */
export function resetExtensionBootstrap(): void {
  bootstrapPromise = null;
}

export async function bootstrapExtensions(): Promise<LoadedExtension[]> {
  if (bootstrapPromise) {
    return bootstrapPromise;
  }
  const promise = (async () => {
    registerBaseSharedModules();
    exposeHostApiVersion();

    const sources = getExtensionSources();

    if (sources.length === 0) {
      setLoadedExtensions([]);
      applyDocumentBranding([]);
      await initializeI18n();
      return [];
    }

    const loaded = await loadExtensions({
      sources,
      context: {
        logger,
      },
      profileName: getShellProfile().name,
    });

    applyExtensionProfileOverrides(loaded);

    applyExtensionDefinitions(loaded);
    setLoadedExtensions(loaded);
    applyDocumentBranding(loaded);
    await initializeI18n();
    await loadExtensionI18nFromBaseUrl(loaded);
    applyExtensionI18nResources(loaded);

    return loaded;
  })();

  bootstrapPromise = promise;

  // Contract (docs/design/extension-system.md §3.4): a *successful* bootstrap is
  // memoized so repeated calls reuse the completed result instead of re-applying
  // languages / themes / styles / builtin pages / page transformers. Only a failed
  // bootstrap is reset so a later call can retry it.
  promise.catch(() => {
    if (bootstrapPromise === promise) {
      bootstrapPromise = null;
    }
  });

  return promise;
}
