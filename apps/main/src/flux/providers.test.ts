import { beforeEach, describe, expect, it, vi } from 'vitest';

const mockNopRpcRequest = vi.fn();

vi.mock('../services/http', () => ({
  nopRpcRequest: (...args: unknown[]) => mockNopRpcRequest(...args),
}));

describe('fetchFluxDict', () => {
  beforeEach(() => {
    vi.resetModules();
    vi.unstubAllEnvs();
    mockNopRpcRequest.mockReset();
  });

  it('returns mock role dict when mock mode is enabled', { timeout: 20_000 }, async () => {
    vi.stubEnv('VITE_ENABLE_MOCK', 'true');
    const { fetchFluxDict } = await import('./providers');

    const result = await fetchFluxDict('role');

    expect(result).toEqual({
      name: 'role',
      options: [
        { label: '管理员', value: 'admin' },
        { label: '用户', value: 'user' },
        { label: '访客', value: 'guest' },
      ],
    });
  });

  it('returns mock status dict when mock mode is enabled', { timeout: 20_000 }, async () => {
    vi.stubEnv('VITE_ENABLE_MOCK', 'true');
    const { fetchFluxDict } = await import('./providers');

    const result = await fetchFluxDict('status');

    expect(result).toEqual({
      name: 'status',
      options: [
        { label: '启用', value: 'active' },
        { label: '禁用', value: 'disabled' },
      ],
    });
  });

  it(
    'falls through to the real RPC for dict names outside both mock registries',
    { timeout: 20_000 },
    async () => {
      vi.stubEnv('VITE_ENABLE_MOCK', 'true');
      const { fetchFluxDict } = await import('./providers');
      mockNopRpcRequest.mockResolvedValue({
        status: 0,
        data: { name: 'erp/pay-type', options: [{ label: '现金', value: '1' }] },
      });

      const result = await fetchFluxDict('erp/pay-type');

      // 未注册的字典名不能在 mock 下静默回空数组——必须穿透到真实链路供数
      expect(mockNopRpcRequest).toHaveBeenCalledWith(
        expect.objectContaining({
          url: '@query:DictProvider__getDict',
          data: { dictName: 'erp/pay-type' },
        }),
      );
      expect(result).toEqual({
        name: 'erp/pay-type',
        options: [{ label: '现金', value: '1' }],
      });
    },
  );

  it(
    'propagates RPC failure for dict names outside both mock registries',
    { timeout: 20_000 },
    async () => {
      vi.stubEnv('VITE_ENABLE_MOCK', 'true');
      const { fetchFluxDict } = await import('./providers');
      mockNopRpcRequest.mockResolvedValue({ status: -1, msg: 'dict backend down' });

      await expect(fetchFluxDict('erp/pay-type')).rejects.toThrow('dict backend down');
    },
  );

  it(
    'calls nopRpcRequest with correct REST RPC endpoint in production mode',
    { timeout: 20_000 },
    async () => {
      vi.stubEnv('VITE_ENABLE_MOCK', 'false');
      mockNopRpcRequest.mockResolvedValue({
        status: 0,
        data: {
          name: 'role',
          options: [{ label: 'Admin', value: 'admin' }],
        },
      });
      const { fetchFluxDict } = await import('./providers');

      const result = await fetchFluxDict('role');

      expect(mockNopRpcRequest).toHaveBeenCalledWith({
        url: '@query:DictProvider__getDict',
        data: { dictName: 'role' },
        signal: undefined,
      });
      expect(result).toEqual({
        name: 'role',
        options: [{ label: 'Admin', value: 'admin' }],
      });
    },
  );

  it('rejects when signal is already aborted', { timeout: 20_000 }, async () => {
    vi.stubEnv('VITE_ENABLE_MOCK', 'false');
    const { fetchFluxDict } = await import('./providers');

    const controller = new AbortController();
    controller.abort(new Error('Cancelled by test'));

    await expect(fetchFluxDict('role', controller.signal)).rejects.toThrow('Cancelled by test');
    expect(mockNopRpcRequest).not.toHaveBeenCalled();
  });
});
