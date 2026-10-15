import type {
  ExtensionModule,
  ExtensionSource,
  LoadExtensionsOptions,
  LoadedExtension,
  ShellExtension,
} from '@nop-chaos/shared';
import { resolveSameOriginPath } from '@nop-chaos/shared';

export const DEFAULT_EXTENSION_TIMEOUT_MS = 10_000;

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null;
}

function isStringArray(value: unknown): value is string[] {
  return Array.isArray(value) && value.every((item) => typeof item === 'string');
}

function isExtensionLanguageArray(value: unknown): boolean {
  return (
    Array.isArray(value) &&
    value.every(
      (item) =>
        isRecord(item) && typeof item.code === 'string' && typeof item.labelKey === 'string',
    )
  );
}

/**
 * Structural validation for the `ShellExtension` contract.
 *
 * Every array/object-typed field that `applyExtensionDefinitions` (and the i18n
 * loaders) iterate is validated here so a malformed extension is rejected at load
 * time — logged and skipped per-source by `loadExtensions` — instead of throwing a
 * `TypeError` during bootstrap, which would abort the whole host startup.
 */
function isShellExtension(value: unknown): value is ShellExtension {
  if (!isRecord(value) || typeof value.id !== 'string' || value.id.length === 0) {
    return false;
  }

  if ('order' in value && value.order !== undefined) {
    if (typeof value.order !== 'number' || !Number.isFinite(value.order)) {
      return false;
    }
  }

  if (
    'minHostApiVersion' in value &&
    value.minHostApiVersion !== undefined &&
    typeof value.minHostApiVersion !== 'string'
  ) {
    return false;
  }

  if ('profiles' in value && value.profiles !== undefined && !isStringArray(value.profiles)) {
    return false;
  }

  if ('setup' in value && value.setup !== undefined && typeof value.setup !== 'function') {
    return false;
  }

  if (
    'supportedLanguages' in value &&
    value.supportedLanguages !== undefined &&
    !isExtensionLanguageArray(value.supportedLanguages)
  ) {
    return false;
  }

  if (
    'languages' in value &&
    value.languages !== undefined &&
    !isExtensionLanguageArray(value.languages)
  ) {
    return false;
  }

  if ('themes' in value && value.themes !== undefined) {
    if (
      !Array.isArray(value.themes) ||
      value.themes.some(
        (item) =>
          !isRecord(item) ||
          typeof item.id !== 'string' ||
          typeof item.labelKey !== 'string' ||
          ('descriptionKey' in item &&
            item.descriptionKey !== undefined &&
            typeof item.descriptionKey !== 'string') ||
          ('cssHref' in item && item.cssHref !== undefined && typeof item.cssHref !== 'string'),
      )
    ) {
      return false;
    }
  }

  if ('styles' in value && value.styles !== undefined) {
    if (
      !Array.isArray(value.styles) ||
      value.styles.some(
        (item) =>
          !isRecord(item) ||
          typeof item.id !== 'string' ||
          typeof item.href !== 'string' ||
          ('scope' in item &&
            item.scope !== undefined &&
            item.scope !== 'shell' &&
            item.scope !== 'plugin'),
      )
    ) {
      return false;
    }
  }

  if ('builtinPages' in value && value.builtinPages !== undefined) {
    if (
      !Array.isArray(value.builtinPages) ||
      value.builtinPages.some(
        (item) =>
          !isRecord(item) ||
          typeof item.componentId !== 'string' ||
          (typeof item.component !== 'function' && !isRecord(item.component)),
      )
    ) {
      return false;
    }
  }

  if ('pageTransformers' in value && value.pageTransformers !== undefined) {
    if (
      !Array.isArray(value.pageTransformers) ||
      value.pageTransformers.some(
        (item) =>
          !isRecord(item) ||
          typeof item.id !== 'string' ||
          typeof item.transform !== 'function' ||
          ('order' in item &&
            item.order !== undefined &&
            (typeof item.order !== 'number' || !Number.isFinite(item.order))),
      )
    ) {
      return false;
    }
  }

  if ('i18nResources' in value && value.i18nResources !== undefined) {
    if (
      !Array.isArray(value.i18nResources) ||
      value.i18nResources.some(
        (item) =>
          !isRecord(item) ||
          typeof item.lng !== 'string' ||
          !isRecord(item.resource) ||
          ('ns' in item && item.ns !== undefined && typeof item.ns !== 'string'),
      )
    ) {
      return false;
    }
  }

  if ('i18n' in value && value.i18n !== undefined) {
    if (
      !isRecord(value.i18n) ||
      typeof value.i18n.baseUrl !== 'string' ||
      !isStringArray(value.i18n.languages)
    ) {
      return false;
    }
  }

  if ('userMenuItems' in value && value.userMenuItems !== undefined) {
    if (
      !Array.isArray(value.userMenuItems) ||
      value.userMenuItems.some((item) => !isRecord(item) || typeof item.id !== 'string')
    ) {
      return false;
    }
  }

  return true;
}

function withTimeout<T>(
  promise: Promise<T>,
  sourceId: string,
  phase: 'load' | 'resolve' | 'setup',
): Promise<T> {
  return new Promise((resolve, reject) => {
    const timeoutId = globalThis.setTimeout(() => {
      reject(
        new Error(
          `Extension '${sourceId}' ${phase} timed out after ${DEFAULT_EXTENSION_TIMEOUT_MS}ms`,
        ),
      );
    }, DEFAULT_EXTENSION_TIMEOUT_MS);

    promise
      .then((value) => {
        globalThis.clearTimeout(timeoutId);
        resolve(value);
      })
      .catch((error) => {
        globalThis.clearTimeout(timeoutId);
        reject(error);
      });
  });
}

async function resolveExtensionExport(mod: ExtensionModule): Promise<unknown> {
  if (mod.default) {
    return mod.default;
  }

  if (mod.extension) {
    return mod.extension;
  }

  if (typeof mod.getExtension === 'function') {
    return mod.getExtension();
  }

  return undefined;
}

interface SystemApi {
  import<T = unknown>(url: string): Promise<T>;
}

function getSystemApi(): SystemApi | undefined {
  const system = (globalThis as typeof globalThis & { System?: SystemApi }).System;
  return system;
}

/**
 * `.system.js` entries are SystemJS bundles that consume the host's shared
 * modules (react, @nop-chaos/ui, ...) through the host import map — the same
 * mechanism as remote plugins. Loading them through `System.import` (instead
 * of native ESM `import()`) guarantees every shared module is a single
 * runtime instance shared with the host, avoiding duplicate-React breakage.
 */
async function loadSystemJsEntry(entry: string): Promise<ExtensionModule> {
  const system = getSystemApi();

  if (!system?.import) {
    throw new Error(`SystemJS is required to load system-format extension entry: ${entry}`);
  }

  return system.import<ExtensionModule>(entry);
}

async function loadExtensionModule(source: ExtensionSource): Promise<ExtensionModule> {
  if ('load' in source) {
    return source.load();
  }

  const entryUrl = resolveSameOriginPath(source.entry).href;

  if (source.entry.endsWith('.system.js')) {
    return loadSystemJsEntry(entryUrl);
  }

  return import(/* @vite-ignore */ entryUrl) as Promise<ExtensionModule>;
}

function normalizeExtension(raw: unknown, source: ExtensionSource): ShellExtension {
  if (!isShellExtension(raw)) {
    throw new Error(
      `Extension '${source.id}' must export a valid ShellExtension contract (non-empty 'id' plus valid optional fields)`,
    );
  }

  return raw;
}

export async function loadExtensions({
  sources,
  context,
  profileName,
}: LoadExtensionsOptions): Promise<LoadedExtension[]> {
  const loaded: LoadedExtension[] = [];

  for (const source of sources.filter((item) => item.enabled !== false)) {
    try {
      const mod = await withTimeout(loadExtensionModule(source), source.id, 'load');
      const raw = await withTimeout(resolveExtensionExport(mod), source.id, 'resolve');
      const extension = normalizeExtension(raw, source);

      if (profileName && extension.profiles && extension.profiles.length > 0) {
        if (!extension.profiles.includes(profileName)) {
          context.logger.info(
            `Skipping extension '${source.id}' because profile '${profileName}' is not in its profiles list`,
          );
          continue;
        }
      }

      if (extension.setup) {
        await withTimeout(Promise.resolve(extension.setup(context)), source.id, 'setup');
      }
      loaded.push({ source, extension });
    } catch (error) {
      const message = error instanceof Error ? error.message : 'Unknown extension load error';
      context.logger.error(`Failed to load extension '${source.id}': ${message}`);
    }
  }

  return loaded.sort((a, b) => (a.extension.order ?? 0) - (b.extension.order ?? 0));
}
