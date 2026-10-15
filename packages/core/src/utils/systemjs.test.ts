import { beforeEach, describe, expect, it, vi } from 'vitest';
import { registerSharedModules } from './systemjs';

describe('systemjs utils', () => {
  beforeEach(() => {
    delete (
      globalThis as typeof globalThis & {
        System?: {
          import: (url: string) => Promise<unknown>;
          addImportMap: (map: { imports: Record<string, string> }) => void;
          set: (name: string, module: unknown) => void;
        };
      }
    ).System;
  });

  it('registerSharedModules registers modules with import map and System.set', () => {
    const addImportMap = vi.fn();
    const set = vi.fn();
    const reactModule = { createElement: () => {} };
    const reactDomModule = { createRoot: () => {} };

    vi.stubGlobal('System', { import: vi.fn(), addImportMap, set });

    registerSharedModules({ react: reactModule, 'react-dom': reactDomModule });

    expect(addImportMap).toHaveBeenCalledTimes(2);
    expect(set).toHaveBeenCalledTimes(2);
    expect(set).toHaveBeenCalledWith(expect.stringContaining('react.js'), reactModule);
    expect(set).toHaveBeenCalledWith(expect.stringContaining('react-dom.js'), reactDomModule);
  });

  it('registerSharedModules uses custom basePath', () => {
    const addImportMap = vi.fn();
    const set = vi.fn();

    vi.stubGlobal('System', { import: vi.fn(), addImportMap, set });

    registerSharedModules({ react: {} }, '/custom-shared/');

    expect(addImportMap).toHaveBeenCalledWith({
      imports: { react: expect.stringContaining('/custom-shared/react.js') },
    });
  });
});
