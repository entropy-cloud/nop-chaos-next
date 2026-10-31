import { beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';

const mockI18n = { language: 'zh-CN' };

vi.mock('../config/i18n', () => ({
  default: mockI18n,
}));

vi.mock('../config/i18n/languages', async () => {
  const actual = await vi.importActual<typeof import('../config/i18n/languages')>(
    '../config/i18n/languages',
  );
  return actual;
});

const mockWithPageCache = vi.fn();
const mockWithDictCache = vi.fn();
const mockFetchFluxPage = vi.fn();
const mockFetchFluxDict = vi.fn();
const mockConfirmInApp = vi.fn();
const mockMainHttpClientRequest = vi.fn();
const mockNopRpcRequest = vi.fn();

vi.mock('@nop-chaos/ui', () => ({
  toast: Object.assign(vi.fn(), {
    success: vi.fn(),
    error: vi.fn(),
    warning: vi.fn(),
  }),
}));

vi.mock('./cache', () => ({
  withPageCache: (...args: unknown[]) => mockWithPageCache(...args),
  withDictCache: (...args: unknown[]) => mockWithDictCache(...args),
}));

vi.mock('./providers', () => ({
  fetchFluxPage: (...args: unknown[]) => mockFetchFluxPage(...args),
  fetchFluxDict: (...args: unknown[]) => mockFetchFluxDict(...args),
}));

vi.mock('../services/confirm', () => ({
  confirmInApp: (...args: unknown[]) => mockConfirmInApp(...args),
}));

vi.mock('../services/http', () => ({
  mainHttpClient: { request: (...args: unknown[]) => mockMainHttpClientRequest(...args) },
  nopRpcRequest: (...args: unknown[]) => mockNopRpcRequest(...args),
}));

describe('createMainFluxEnv', () => {
  let createMainFluxEnv: (typeof import('./adapter'))['createMainFluxEnv'];

  beforeAll(async () => {
    const mod = await import('./adapter');
    createMainFluxEnv = mod.createMainFluxEnv;
  });

  beforeEach(() => {
    vi.clearAllMocks();
    mockI18n.language = 'zh-CN';
  });

  it('sets locale from i18n language at creation time', () => {
    const env = createMainFluxEnv({ navigate: vi.fn() });

    expect(env.locale).toBe('zh-CN');
  });

  it('reflects current i18n language when locale is read at creation time', () => {
    mockI18n.language = 'en-US';
    const env = createMainFluxEnv({ navigate: vi.fn() });

    expect(env.locale).toBe('en-US');
  });

  it('loadPage delegates to withPageCache and fetchFluxPage', async () => {
    const expectedSchema = { type: 'page', body: [{ type: 'tpl', tpl: 'hello' }] };
    mockWithPageCache.mockImplementation((_locale: string, _path: string, loader: () => unknown) =>
      loader(),
    );
    mockFetchFluxPage.mockResolvedValue(expectedSchema);

    const env = createMainFluxEnv({ navigate: vi.fn() });
    const result = await env.loadPage!('/mock/test.json');

    expect(result).toBe(expectedSchema);
    expect(mockWithPageCache).toHaveBeenCalledWith(
      'zh-CN',
      '/mock/test.json',
      expect.any(Function),
    );
    expect(mockFetchFluxPage).toHaveBeenCalledWith('/mock/test.json', undefined);
  });

  it('loadDict delegates to withDictCache and fetchFluxDict', async () => {
    const expectedDict = { name: 'role', options: [{ label: 'Admin', value: 'admin' }] };
    mockWithDictCache.mockImplementation((_locale: string, _name: string, loader: () => unknown) =>
      loader(),
    );
    mockFetchFluxDict.mockResolvedValue(expectedDict);

    const env = createMainFluxEnv({ navigate: vi.fn() });
    const result = await env.loadDict!('role');

    expect(result).toBe(expectedDict);
    expect(mockWithDictCache).toHaveBeenCalledWith('zh-CN', 'role', expect.any(Function));
    expect(mockFetchFluxDict).toHaveBeenCalledWith('role', undefined);
  });

  it('reportSchemaDiagnostics records to fluxDebug without debug flag and routes console by severity', () => {
    const fakeWindow: { __FLUX_DEBUG__?: boolean; __fluxDebug?: unknown[] } = {
      __FLUX_DEBUG__: false,
      __fluxDebug: [],
    };
    vi.stubGlobal('window', fakeWindow);
    const warnSpy = vi.spyOn(console, 'warn').mockImplementation(() => {});
    const errorSpy = vi.spyOn(console, 'error').mockImplementation(() => {});

    const env = createMainFluxEnv({ navigate: vi.fn() });
    env.reportSchemaDiagnostics!({
      code: 'unknown-property',
      path: 'body[0]',
      message: 'unknown property "text" on button',
      severity: 'warning',
      source: 'renderer',
      sourceLocation: { file: '/app/mall/mobile/home.flux.yaml' },
    });
    env.reportSchemaDiagnostics!({
      code: 'invalid-root',
      path: '',
      message: 'root must be an object',
      severity: 'error',
      source: 'core',
    });

    expect(fakeWindow.__fluxDebug).toHaveLength(2);
    expect(fakeWindow.__fluxDebug![0]).toMatchObject({
      phase: 'diagnostic',
      code: 'unknown-property',
      severity: 'warning',
      source: 'renderer',
      path: 'body[0]',
      url: '/app/mall/mobile/home.flux.yaml',
    });
    expect(fakeWindow.__fluxDebug![1]).toMatchObject({ phase: 'diagnostic', severity: 'error' });
    expect(warnSpy).toHaveBeenCalledTimes(1);
    expect(warnSpy.mock.calls[0][0]).toContain('[flux] schema warning unknown-property');
    expect(errorSpy).toHaveBeenCalledTimes(1);
    expect(errorSpy.mock.calls[0][0]).toContain('[flux] schema error invalid-root');

    warnSpy.mockRestore();
    errorSpy.mockRestore();
    vi.unstubAllGlobals();
  });
});

// 注册在 adapter 模块加载时的 GenPage 兼容转换器（flux:genpage-static-fields / flux:genpage-tree-source）。
describe('GenPage compat page transformers', () => {
  beforeAll(async () => {
    await import('./adapter');
  });

  beforeEach(() => {
    vi.clearAllMocks();
  });

  it('wraps legacy static fields inside forms with label+value containers', async () => {
    const { applyPageTransformers } = await import('@nop-chaos/extension-host');
    const schema = {
      type: 'page',
      body: [
        {
          type: 'form',
          body: [{ type: 'text', name: 'userName', label: '用户名' }],
        },
      ],
    };

    const result = (await applyPageTransformers(schema, { schemaPath: 'x', pageType: 'flux' })) as {
      body: Array<{ body: Array<Record<string, unknown>> }>;
    };
    const field = result.body[0].body[0] as {
      type: string;
      className?: string;
      body: Array<Record<string, unknown>>;
    };

    expect(field.type).toBe('container');
    expect(field.className).toContain('flux-static-field');
    expect(field.body[0]).toMatchObject({ type: 'text', text: '用户名' });
    // 值节点保留 name 绑定（flux text 节点经 name 从作用域取值）
    expect(field.body[1]).toMatchObject({ type: 'text', name: 'userName' });
  });

  it('does NOT convert crud column definitions sharing the same static field shape', async () => {
    const { applyPageTransformers } = await import('@nop-chaos/extension-host');
    const column = { type: 'text', name: 'userName', label: '用户名' };
    const schema = {
      type: 'page',
      body: [{ type: 'crud', columns: [column] }],
    };

    const result = (await applyPageTransformers(schema, { schemaPath: 'x', pageType: 'flux' })) as {
      body: Array<{ columns: Array<Record<string, unknown>> }>;
    };

    expect(result.body[0].columns[0]).toBe(column);
  });

  it('converts form mapping fields to strict-equality formula text and strips HTML', async () => {
    const { applyPageTransformers } = await import('@nop-chaos/extension-host');
    const schema = {
      type: 'page',
      body: [
        {
          type: 'form',
          body: [
            {
              type: 'mapping',
              name: 'changePwdAtLogin',
              label: '登陆后立刻修改密码',
              map: {
                '0': "<span class='label label-warning'>否</span>",
                '1': "<span class='label label-success'>是</span>",
              },
            },
          ],
        },
      ],
    };

    const result = (await applyPageTransformers(schema, { schemaPath: 'x', pageType: 'flux' })) as {
      body: Array<{ body: Array<Record<string, unknown>> }>;
    };
    const container = result.body[0].body[0] as { body: Array<Record<string, unknown>> };
    const valueNode = container.body[1];

    expect(valueNode.type).toBe('text');
    const text = String(valueNode.text);
    expect(text).toContain('changePwdAtLogin === "0"');
    expect(text).toContain('changePwdAtLogin === 0');
    expect(text).toContain('否');
    expect(text).not.toContain('<span');
    expect(text).not.toContain('map');
  });

  it('maps fa icons to lucide names and drops unknown fa icons', async () => {
    const { applyPageTransformers } = await import('@nop-chaos/extension-host');
    const schema = {
      type: 'page',
      body: [
        { type: 'button', label: '新增', icon: 'fa fa-plus pull-left' },
        { type: 'button', label: '神秘', icon: 'fa fa-snapchat' },
      ],
    };

    const result = (await applyPageTransformers(schema, { schemaPath: 'x', pageType: 'flux' })) as {
      body: Array<{ icon?: string }>;
    };

    expect(result.body[0].icon).toBe('plus');
    expect(result.body[1].icon).toBeUndefined();
  });

  it('inlines input-tree remote source into static options via RPC', async () => {
    const { applyPageTransformers } = await import('@nop-chaos/extension-host');
    mockNopRpcRequest.mockResolvedValue({
      status: 0,
      data: [
        { id: '1', deptName: '总公司', children: [{ id: '10', deptName: '研发部', children: [] }] },
      ],
    });
    const source =
      '@query:NopAuthDept__findList/value:id,label:deptName,children @TreeChildren(max:5)?filter_parentId=__null';
    const schema = {
      type: 'page',
      aside: {
        type: 'form',
        body: [{ type: 'input-tree', name: 'filter_deptId', source }],
      },
    };

    const result = (await applyPageTransformers(schema, { schemaPath: 'x', pageType: 'flux' })) as {
      aside: { body: Array<Record<string, unknown>> };
    };
    // 等待异步 transformer 完成
    await vi.waitFor(() => {
      expect(result.aside.body[0].options).toBeDefined();
    });

    expect(mockNopRpcRequest).toHaveBeenCalledWith(expect.objectContaining({ url: source }));
    const node = result.aside.body[0] as {
      options: Array<Record<string, unknown>>;
      source?: unknown;
    };
    expect(node.source).toBeUndefined();
    expect(node.options[0]).toMatchObject({ label: '总公司', value: '1' });
    expect((node.options[0].children as Array<Record<string, unknown>>)[0]).toMatchObject({
      label: '研发部',
      value: '10',
    });
  });
});
