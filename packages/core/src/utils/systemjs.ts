import 'systemjs';
import { getBaseOrigin, resolveSameOriginPath } from '@nop-chaos/shared';

interface SystemApi {
  addImportMap(map: { imports: Record<string, string> }): void;
  set(name: string, module: unknown): void;
}

function getSystem() {
  return (globalThis as typeof globalThis & { System: SystemApi }).System;
}

function toModuleUrl(path: string) {
  return resolveSameOriginPath(path, getBaseOrigin()).href;
}

export function registerSharedModules(
  sharedModules: Record<string, unknown>,
  basePath = '/nop-shared/',
) {
  const system = getSystem();

  for (const [name, moduleRef] of Object.entries(sharedModules)) {
    const modulePath = `${basePath}${name}.js`;
    const moduleUrl = toModuleUrl(modulePath);

    system.addImportMap({
      imports: {
        [name]: moduleUrl,
      },
    });
    system.set(moduleUrl, moduleRef);
  }
}
