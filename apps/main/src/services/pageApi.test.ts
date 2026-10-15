import { beforeEach, describe, expect, it, vi } from 'vitest';

const mockAjaxFetch = vi.fn();
const mockAjaxQuery = vi.fn();
const mockNopRpcRequest = vi.fn();
const mockLoadSchemaAsset = vi.fn();
const mockI18n = { language: 'zh-CN' };

vi.mock('./http', () => ({
  ajaxFetch: (...args: unknown[]) => mockAjaxFetch(...args),
  ajaxQuery: (...args: unknown[]) => mockAjaxQuery(...args),
  nopRpcRequest: (...args: unknown[]) => mockNopRpcRequest(...args),
}));

vi.mock('./schemaAsset', () => ({
  loadSchemaAsset: (...args: unknown[]) => mockLoadSchemaAsset(...args),
}));

vi.mock('../config/i18n', () => ({
  default: mockI18n,
}));

vi.mock('../config/i18n/languages', async () => {
  const actual = await vi.importActual<typeof import('../config/i18n/languages')>(
    '../config/i18n/languages',
  );
  return actual;
});

describe('pageApi', () => {
  beforeEach(async () => {
    vi.resetModules();
    vi.unstubAllEnvs();
    mockI18n.language = 'zh-CN';
    mockAjaxFetch.mockReset();
    mockAjaxQuery.mockReset();
    mockNopRpcRequest.mockReset();
    mockLoadSchemaAsset.mockReset();

    const { clearPageCache } = await import('./pageApi');
    clearPageCache();
  });

  it('caches backend page queries by locale and path', async () => {
    mockNopRpcRequest.mockResolvedValue({
      status: 0,
      data: { type: 'page', body: [{ type: 'tpl', tpl: 'hello' }] },
    });
    const { fetchPageSchema } = await import('./pageApi');

    const first = await fetchPageSchema('/pages/demo.page.yaml');
    const second = await fetchPageSchema('/pages/demo.page.yaml');

    expect(mockNopRpcRequest).toHaveBeenCalledTimes(1);
    expect(first).toEqual(second);
    expect(first).not.toBe(second);
  });

  it('separates cached pages by locale', async () => {
    mockNopRpcRequest.mockResolvedValue({
      status: 0,
      data: { type: 'page', body: [{ type: 'tpl', tpl: 'hello' }] },
    });
    const { fetchPageSchema } = await import('./pageApi');

    await fetchPageSchema('/pages/demo.page.yaml');
    mockI18n.language = 'en-US';
    await fetchPageSchema('/pages/demo.page.yaml');

    expect(mockNopRpcRequest).toHaveBeenCalledTimes(2);
  });

  it('does not keep failed backend queries in cache', async () => {
    mockNopRpcRequest
      .mockRejectedValueOnce(new Error('boom'))
      .mockResolvedValueOnce({ status: 0, data: { type: 'page' } });
    const { fetchPageSchema } = await import('./pageApi');

    await expect(fetchPageSchema('/pages/demo.page.yaml')).rejects.toThrow('boom');
    await expect(fetchPageSchema('/pages/demo.page.yaml')).resolves.toEqual({ type: 'page' });

    expect(mockNopRpcRequest).toHaveBeenCalledTimes(2);
  });

  it('caches direct /p page fetches', async () => {
    mockAjaxFetch.mockResolvedValue({ type: 'page', body: [] });
    const { fetchPageSchema } = await import('./pageApi');

    await fetchPageSchema('/p/demo.page.yaml');
    await fetchPageSchema('/p/demo.page.yaml');

    expect(mockAjaxFetch).toHaveBeenCalledTimes(1);
    expect(mockAjaxFetch).toHaveBeenCalledWith('/p/demo.page.yaml', { method: 'GET' });
  });

  it('caches static schema asset loads', async () => {
    vi.stubEnv('VITE_ENABLE_MOCK', 'false');
    mockLoadSchemaAsset.mockResolvedValue({ type: 'page', body: [] });
    const { fetchPageSchema } = await import('./pageApi');

    await fetchPageSchema('/assets/demo.json');
    await fetchPageSchema('/assets/demo.json');

    expect(mockLoadSchemaAsset).toHaveBeenCalledTimes(1);
  });
});
