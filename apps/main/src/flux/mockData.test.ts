import { beforeEach, describe, expect, it, vi } from 'vitest';

// mockData 的 tryMockNopRpc 只在 isMockEnabled() 时命中；用例统一 stub 为 true
vi.mock('../config/env', async (importOriginal) => {
  const actual = await importOriginal<typeof import('../config/env')>();
  return { ...actual };
});

describe('flux mock data layer (dev:mock 标准测试页供数)', () => {
  beforeEach(() => {
    vi.resetModules();
    vi.unstubAllEnvs();
  });

  async function setup() {
    vi.stubEnv('VITE_ENABLE_MOCK', 'true');
    const { tryMockNopRpc } = await import('./mockData');
    return { tryMockNopRpc };
  }

  it('findPage returns paged users with stdOp QueryBean semantics', async () => {
    const { tryMockNopRpc } = await setup();

    const resp = (await tryMockNopRpc('@query:NopAuthUser__findPage?page=1&perPage=2', {
      pagination: { currentPage: 1, pageSize: 2 },
    }))!;
    expect(resp.status).toBe(0);
    const data = resp.data as { total: number; items: Array<Record<string, unknown>> };
    expect(data.total).toBeGreaterThanOrEqual(5);
    expect(data.items).toHaveLength(2);
    expect(data.items[0]).toMatchObject({ userName: 'alice', status_label: '启用' });
  });

  it('findPage applies contains filter from queryForm fields', async () => {
    const { tryMockNopRpc } = await setup();

    const resp = (await tryMockNopRpc('@query:NopAuthUser__findPage', {
      query: { filter_userName__contains: 'ali' },
    }))!;
    const data = resp.data as { total: number; items: Array<Record<string, unknown>> };
    expect(data.total).toBe(1);
    expect(data.items[0].userName).toBe('alice');
  });

  it('save then get round-trips a new user and applies dict labels', async () => {
    const { tryMockNopRpc } = await setup();

    // resolver 对 save 走 argDataMap：入参整体包成 {data: <表单数据>}，mock 收到的 body.data 即表单数据
    await tryMockNopRpc('@query:NopAuthUser__save', {
      userName: 'frank',
      nickName: 'Frank',
      status: 1,
      gender: 1,
      deptId: '10',
    });
    const list = (await tryMockNopRpc('@query:NopAuthUser__findPage', {
      query: { filter_userName__eq: 'frank' },
    }))!;
    const items = (list.data as { items: Array<Record<string, unknown>> }).items;
    expect(items).toHaveLength(1);
    expect(items[0]).toMatchObject({
      status_label: '启用',
      gender_label: '男',
      dept: { deptName: '研发部' },
    });
  });

  it('delete removes and batchDelete accepts csv ids', async () => {
    const { tryMockNopRpc } = await setup();

    await tryMockNopRpc('/r/NopAuthUser__batchDelete?ids=1,2', {});
    const list = (await tryMockNopRpc('@query:NopAuthUser__findPage', {}))!;
    const names = (list.data as { items: Array<{ userName: string }> }).items.map(
      (r) => r.userName,
    );
    expect(names).not.toContain('alice');
    expect(names).not.toContain('bob');

    await tryMockNopRpc('@query:NopAuthUser__delete?id=3', {});
    const after = (await tryMockNopRpc('@query:NopAuthUser__findPage', {}))!;
    expect(
      (after.data as { items: Array<{ userName: string }> }).items.map((r) => r.userName),
    ).not.toContain('carol');
  });

  it('returns null for endpoints outside the mock registry so callers hit the real link', async () => {
    const { tryMockNopRpc } = await setup();

    expect(await tryMockNopRpc('@query:LoginApi__login', {})).toBeNull();
    expect(await tryMockNopRpc('not-an-rpc-url', {})).toBeNull();
  });

  it('is inert when mock mode is disabled (production builds hit the real backend)', async () => {
    vi.stubEnv('VITE_ENABLE_MOCK', 'false');
    const { tryMockNopRpc } = await import('./mockData');
    expect(await tryMockNopRpc('@query:NopAuthUser__findPage', {})).toBeNull();
  });
});
