import type { NopRpcResolution } from './nopRpcResolver';
import { resolveNopRpcUrl } from './nopRpcResolver';

function result(
  url: string,
  data?: unknown,
  selection?: string,
  explicitDataKeys?: string[],
  scopeData?: unknown,
): NopRpcResolution {
  const res = resolveNopRpcUrl(url, data ?? null, selection, explicitDataKeys, scopeData);
  if (!res) throw new Error(`resolveNopRpcUrl returned null for: ${url}`);
  return res;
}

function r(url: string, data?: unknown, selection?: string): NopRpcResolution | null {
  return resolveNopRpcUrl(url, data ?? null, selection);
}

/** URL-param assertions isolated from dispatched-scope merging. */
function urlOnly(url: string, data?: unknown): NopRpcResolution {
  return result(url, data, undefined, []);
}

import { describe, expect, it } from 'vitest';

describe('route: @query', () => {
  it('routes to /r/ with POST', () => {
    expect(r('@query:LoginApi__getInfo')).toMatchObject({
      url: '/r/LoginApi__getInfo',
      method: 'POST',
    });
  });
  it('passes through unknown operations', () => {
    const res = result('@query:LoginApi__getInfo', { path: '/x' });
    expect(res.data).toEqual({ path: '/x' });
  });
});

describe('route: /r/', () => {
  it('routes as-is', () => {
    const res = result('/r/NopAuthUser__findPage?page=2&perPage=20');
    expect(res).toMatchObject({ url: '/r/NopAuthUser__findPage', method: 'POST' });
  });
  it('filters __ fields recursively', () => {
    const res = result('/r/NopAuthUser__findPage', {
      query: { filter: { userName: 'test' }, __internal: 'x' },
      __autoPagination: { page: 1, perPage: 10 },
      '@version': 2,
    });
    expect(res.data).toEqual({ query: { filter: { userName: 'test' } } });
  });
  it('filters $ prefixed runtime state fields (e.g. $form)', () => {
    const res = result('/r/NopAuthResource__save', {
      siteId: 'main',
      resourceId: 'e2e_res_1',
      $form: { id: 'add', name: 'add', submitting: true, valid: true },
      $scope: { dirty: false },
    });
    expect(res.data).toEqual({ siteId: 'main', resourceId: 'e2e_res_1' });
  });
  it('passes through non-special fields', () => {
    const res = result('/r/NopAuthResource__findList', {
      filter_displayName__contains: 'test',
    });
    expect(res.data).toEqual({ filter_displayName__contains: 'test' });
  });
  it('works with no data', () => {
    expect(r('/r/NopAuthUser__findPage')).toMatchObject({ url: '/r/NopAuthUser__findPage' });
  });
});

describe('@query findPage', () => {
  it('page=2&perPage=20 → offset=20 limit=20', () => {
    const res = result('@query:NopAuthUser__findPage?page=2&perPage=20');
    expect(res.data).toMatchObject({ query: { offset: 20, limit: 20 } });
  });
  it('converts filter_XX to TreeBean', () => {
    const res = result('@query:NopAuthUser__findPage', {
      filter_userName__contains: 'john',
      filter_status: '1',
    });
    expect(res.data).toMatchObject({
      query: {
        filter: {
          $body: [
            { $type: 'contains', name: 'userName', value: 'john' },
            { $type: 'eq', name: 'status', value: '1' },
          ],
        },
      },
    });
  });
  it('converts filter_XX nested inside query (flux shape) to TreeBean and removes residual keys', () => {
    const res = result('@query:NopAuthUser__findPage', {
      query: {
        filter_status__eq: '1',
        filter_userName__contains: 'john',
        filter_createdAt__between: '2026-01-01,2026-02-01',
        limit: 10,
      },
      pagination: { currentPage: 1, pageSize: 10 },
      sort: { column: 'userName', direction: 'asc' },
      filters: {},
      selection: [],
    });
    expect(res.data).toMatchObject({
      query: {
        limit: 10,
        filter: {
          $body: [
            { $type: 'eq', name: 'status', value: '1' },
            { $type: 'contains', name: 'userName', value: 'john' },
            { $type: 'between', name: 'createdAt', min: '2026-01-01', max: '2026-02-01' },
          ],
        },
      },
    });
    const query = (res.data as { query: Record<string, unknown> }).query;
    expect(Object.keys(query)).not.toContain('filter_status__eq');
    expect(Object.keys(query)).not.toContain('filter_userName__contains');
    expect(Object.keys(query)).not.toContain('filter_createdAt__between');
    expect(Object.keys(query)).toContain('filter');
  });
  it('merges nested query filter_XX with existing query.filter', () => {
    const res = result('@query:NopAuthUser__findPage', {
      query: {
        filter: { $type: 'and', $body: [{ $type: 'eq', name: 'deptId', value: 10 }] },
        filter_status__eq: '1',
      },
    });
    expect(res.data).toMatchObject({
      query: {
        filter: {
          $body: [
            { $type: 'and', $body: [{ $type: 'eq', name: 'deptId', value: 10 }] },
            { $type: 'and', $body: [{ $type: 'eq', name: 'status', value: '1' }] },
          ],
        },
      },
    });
    const query = (res.data as { query: Record<string, unknown> }).query;
    expect(Object.keys(query)).not.toContain('filter_status__eq');
  });
  it('merges existing query.filter with filter_XX', () => {
    const res = result('@query:NopAuthUser__findPage', {
      query: { filter: { $type: 'and', $body: [{ $type: 'eq', name: 'status', value: 1 }] } },
      filter_userName__contains: 'test',
    });
    expect(res.data).toMatchObject({
      query: {
        filter: {
          $body: [
            { $type: 'and', $body: [{ $type: 'eq', name: 'status', value: 1 }] },
            { $type: 'and', $body: [{ $type: 'contains', name: 'userName', value: 'test' }] },
          ],
        },
      },
    });
  });
  it('converts orderField/orderDir to orderBy', () => {
    const res = result('@query:NopAuthUser__findPage', {
      orderField: 'userName',
      orderDir: 'desc',
    });
    expect(res.data).toMatchObject({ query: { orderBy: [{ name: 'userName', desc: true }] } });
  });
  it('handles page from URL params and data merging', () => {
    // 模拟 nopRpcRequest 合并 params 后的情景：
    // 1. URL query params: page=1&perPage=10 (from __autoPagination in buildUrlWithParams)
    // 2. api.params = { page: 1, perPage: 10 } (已合并到 data)
    // 3. api.data = { query: { filter: {...} } }
    const data = {
      query: { filter: { userName: 'test' } },
      page: 1,
      perPage: 10,
    };
    const res = result('@query:NopAuthUser__findPage?page=1&perPage=10', data);
    // filter 对象保持原样，不会被转换为 TreeBean 格式
    expect(res.data).toMatchObject({
      query: { offset: 0, limit: 10, filter: { userName: 'test' } },
    });
  });
});

describe('@query findList (same argQuery builder)', () => {
  it('applies same transformation as findPage', () => {
    const res = result('@query:NopAuthResource__findList', {
      filter_displayName__contains: 'test',
    });
    expect(res.data).toMatchObject({
      query: { filter: { $body: [{ $type: 'contains', name: 'displayName', value: 'test' }] } },
    });
  });
});

describe('@query get', () => {
  it('extracts id from URL query', () => {
    const res = result('@query:NopAuthRole__get?id=test-role');
    expect(res.data).toMatchObject({ id: 'test-role' });
  });
  it('extracts id from data body', () => {
    const res = result('@query:NopAuthRole__get', { id: 'test-role' });
    expect(res.data).toMatchObject({ id: 'test-role' });
  });
});

describe('@mutation save', () => {
  it('wraps as {data: {fields}}', () => {
    const res = result('@mutation:NopAuthUser__save', { userName: 'test', status: 1 });
    expect(res.data).toEqual({ data: { userName: 'test', status: 1 } });
  });
  it('filters __/@/v_ fields', () => {
    const res = result('@mutation:NopAuthUser__save', {
      userName: 'test',
      __autoPagination: { page: 1 },
      '@v': 2,
      v_t: 'x',
    });
    expect(res.data).toEqual({ data: { userName: 'test' } });
  });
  it('wraps unregistered operations', () => {
    const res = result('@mutation:CustomOp__doSomething', { key: 'val' });
    expect(res.data).toEqual({ data: { key: 'val' } });
  });
  it('keeps named URL params for unregistered mutations', () => {
    const res = result('@mutation:CustomOp__doSomething?key=val');
    expect(res.data).toEqual({ key: 'val' });
  });
  it('expands legacy $name URL params from the dispatched scope', () => {
    const res = urlOnly('@mutation:CustomOp__doSomething?workOrderId=$id', { id: '42' });
    expect(res.data).toEqual({ workOrderId: '42' });
  });
  it('expands nested $form.field URL params', () => {
    const res = urlOnly('@mutation:CustomOp__doSomething?key=$form.key', {
      $form: { key: 'v' },
    });
    expect(res.data).toEqual({ key: 'v' });
  });
  it('prefers $form over form when both exist', () => {
    const res = urlOnly('@mutation:CustomOp__doSomething?key=$form.key', {
      $form: { key: 'from-dollar' },
      form: { key: 'from-plain' },
    });
    expect(res.data).toEqual({ key: 'from-dollar' });
  });
  it('falls back to form when $form is absent', () => {
    const res = urlOnly('@mutation:CustomOp__doSomething?key=$form.key', {
      form: { key: 'from-plain' },
    });
    expect(res.data).toEqual({ key: 'from-plain' });
  });
  it('leaves unresolved $name placeholders untouched', () => {
    const res = urlOnly('@mutation:CustomOp__doSomething?workOrderId=$missing', { id: '42' });
    expect(res.data).toEqual({ workOrderId: '$missing' });
  });
  it('encodes injected values so &, + and % stay inside one param', () => {
    const res = urlOnly('@mutation:CustomOp__doSomething?key=$id', { id: 'a&b+c%' });
    expect(res.data).toEqual({ key: 'a&b+c%' });
  });
  it('does not rewrite flux ${...} expressions', () => {
    const res = urlOnly('@mutation:CustomOp__doSomething?id=${id}', { id: '42' });
    expect(res.data).toEqual({ id: '${id}' });
  });
  it('does not expand object values', () => {
    const res = urlOnly('@mutation:CustomOp__doSomething?key=$obj', { obj: { a: 1 } });
    expect(res.data).toEqual({ key: '$obj' });
  });
  it('joins array values with commas', () => {
    const res = urlOnly('@mutation:CustomOp__doSomething?ids=$ids', { ids: [1, 2] });
    expect(res.data).toEqual({ ids: '1,2' });
  });
  it('keeps registered CRUD args from URL', () => {
    const res = result('@mutation:NopAuthRole__delete?id=r1');
    expect(res.data).toEqual({ id: 'r1' });
  });
  it('expands $name for @query too', () => {
    const res = result('@query:NopAuthUser__get?id=$userId', { userId: 'u1' });
    expect(res.data).toMatchObject({ id: 'u1' });
  });
  it('@selection alone still wraps unregistered mutations', () => {
    const res = result('@mutation:CustomOp__doSomething?@selection=id,name', { key: 'val' });
    expect(res.data).toEqual({ data: { key: 'val' } });
  });
  it('named URL params exclude dispatched scope when no explicit data', () => {
    const res = result(
      '@mutation:CustomOp__doSomething?key=url',
      { id: 'row-1', code: 'ROW-1', key: 'body', pagination: { page: 1 }, ids: ['a'] },
      undefined,
      [],
    );
    expect(res.data).toEqual({ key: 'url' });
  });
  it('merges explicit data keys with URL params', () => {
    const res = result(
      '@mutation:ErpCsTicket__assign?ticketId=$id',
      { id: '2', assignedToId: '9', code: 'TKT-2' },
      undefined,
      ['assignedToId'],
    );
    expect(res.data).toEqual({ ticketId: '2', assignedToId: '9' });
  });
  it('expands $name from the scope chain when the payload lacks the key', () => {
    const res = result(
      '@mutation:ErpCsTicket__assign?ticketId=$id',
      { assignedToId: '9' },
      undefined,
      ['assignedToId'],
      { id: '2' },
    );
    expect(res.data).toEqual({ ticketId: '2', assignedToId: '9' });
  });
  it('URL param wins over an explicit same-name key', () => {
    const res = result('@mutation:CustomOp__doSomething?key=url', { key: 'body' }, undefined, [
      'key',
    ]);
    expect(res.data).toEqual({ key: 'url' });
  });
  it('explicit empty object sends URL params only', () => {
    const res = result('@mutation:CustomOp__doSomething?key=url', { key: 'body' }, undefined, []);
    expect(res.data).toEqual({ key: 'url' });
  });
  it('undefined explicit keys keep the merged payload for compatibility', () => {
    const res = result(
      '@mutation:CustomOp__doSomething?key=url',
      { other: 'x' },
      undefined,
      undefined,
    );
    expect(res.data).toEqual({ other: 'x', key: 'url' });
  });
  it('keeps explicit URL ids', () => {
    const res = result('@mutation:CustomOp__doSomething?ids=1,2', { ids: ['a'] });
    expect(res.data).toEqual({ ids: '1,2' });
  });
  it('strips crud table selection (ids) leaked by includeScope:*', () => {
    // crud checkbox selection 写在 crud scope 的 ids 上，表单弹窗 submitAction
    // 默认 includeScope:'*' 会把它带进 save 提交体，后端按 unknown-prop 拒绝
    const res = result('@mutation:NopAuthRole__save', {
      ids: [],
      roleId: 'r1',
      roleName: '角色',
      isPrimary: 0,
    });
    expect(res.data).toEqual({ data: { roleId: 'r1', roleName: '角色', isPrimary: 0 } });
  });
  it('keeps batchDelete ids (declared argument, not selection leakage)', () => {
    const res = result('@mutation:NopAuthRole__batchDelete', { ids: ['a', 'b'] });
    expect(res.data).toEqual({ ids: ['a', 'b'] });
  });
});

describe('@mutation delete', () => {
  it('extracts id', () => {
    const res = result('@mutation:NopAuthRole__delete', { id: 'role-1' });
    expect(res.data).toMatchObject({ id: 'role-1' });
  });
});

describe('selection', () => {
  it('explicit param wins', () => {
    const res = result('@query:Demo__findPage', null, 'id,name');
    expect(res.url).toBe('/r/Demo__findPage?%40selection=id%2Cname');
    expect(res.selection).toBe('id,name');
  });
  it('URL path fallback', () => {
    const res = result('@query:Demo__findPage/id,name');
    expect(res.url).toBe('/r/Demo__findPage?%40selection=id%2Cname');
    expect(res.selection).toBe('id,name');
  });
  it('omitted when not provided', () => {
    const res = result('@query:Demo__findPage');
    expect(res.url).toBe('/r/Demo__findPage');
    expect(res.selection).toBeUndefined();
  });
  it('encodes properly', () => {
    const res = result('@query:X', null, 'items{id,name}');
    expect(res.url).toBe('/r/X?%40selection=items%7Bid%2Cname%7D');
  });
  it('preserves fixPage-escaped %0A/%20 while encoding the rest (no double encoding)', () => {
    // 服务端 fixPage 把模板换行/缩进转义成 %0A/%20；这些既有转义必须原样保留，
    // 否则二次编码成 %250A/%2520，后端 selection 解析报 scan-invalid-var。
    const res = result(
      '@query:NopAuthDept__findList/value:id,label:deptName,%0A%20children%20@TreeChildren(max:5)?filter_parentId=__null',
    );
    expect(res.url).toBe(
      '/r/NopAuthDept__findList?%40selection=value%3Aid%2Clabel%3AdeptName%2C%0A%20children%20%40TreeChildren(max%3A5)',
    );
  });
  it('encodes a raw path selection that carries no pre-escaping', () => {
    // 例：fetchCurrentUser 的 @query:LoginApi__getLoginUserInfo/<sel>，含裸 {} / :
    const res = result(
      '@query:LoginApi__getLoginUserInfo/username:userName,roles:roleInfos{value:roleId,roleName}',
    );
    expect(res.url).toBe(
      '/r/LoginApi__getLoginUserInfo?%40selection=username%3AuserName%2Croles%3AroleInfos%7Bvalue%3AroleId%2CroleName%7D',
    );
  });
  it('encodes a raw explicit selection (spaces are not pre-escaped)', () => {
    const res = result(
      '@query:NopAuthDept__findList',
      null,
      'id,deptName,children @TreeChildren(max:5)',
    );
    expect(res.url).toBe(
      '/r/NopAuthDept__findList?%40selection=id%2CdeptName%2Cchildren%20%40TreeChildren(max%3A5)',
    );
  });
});

describe('edge', () => {
  it('returns null for non-nop urls', () => {
    expect(r('/api/foo')).toBeNull();
    expect(r('https://example.com/x')).toBeNull();
  });
  it('preserves operationName', () => {
    const res = result('@mutation:NopAuthUser__save', { id: '1' }, 'id,name');
    expect(res.operationName).toBe('NopAuthUser__save');
  });
  it('empty data works', () => {
    const res = result('@query:NopAuthUser__findPage', {});
    expect(res.data).toMatchObject({ query: { offset: 0, limit: 0 } });
  });
});

describe('stdOp extraction: custom method names with underscores', () => {
  it('@query findPage_symbols routes as findPage family (query transform applied)', () => {
    const res = result('@query:NopCodeSymbol__findPage_symbols?indexId=nop-code-e2e', {
      query: { filter_query: 'BizModel' },
      pagination: { currentPage: 1, pageSize: 10 },
      page: '1',
      perPage: '10',
      sort: {},
      filters: {},
      selection: [],
    });
    expect(res.url).toBe('/r/NopCodeSymbol__findPage_symbols');
    const data = res.data as { query: { limit: number; offset: number }; pagination?: unknown };
    // 注册表命中：信封被 argQuery 消化成 QueryBean，而不是原样透传
    expect(data.query.limit).toBe(10);
    expect(data.query.offset).toBe(0);
    expect(data.pagination).toBeUndefined();
  });

  it('@query deleted_findPage routes as findPage family (tail segment match)', () => {
    // CrudBizModel.deleted_findPage(query) 就是 findPage 家族；方法名带自定义前缀
    // deleted_，必须按尾段识别，否则信封原样透传后端报 unknown-operation-arg
    const res = result('@query:NopAuthUser__deleted_findPage', {
      pagination: { currentPage: 1, pageSize: 10 },
      query: { filter_status: '1' },
      sort: {},
      filters: {},
      selection: [],
      page: '1',
      perPage: '10',
    });
    const data = res.data as {
      query: { limit: number; offset: number; filter_status?: string };
      pagination?: unknown;
    };
    expect(data.query.limit).toBe(10);
    expect(data.query.offset).toBe(0);
    expect(data.pagination).toBeUndefined();
  });

  it('middle segment alone does not match a stdOp (batch_get_x stays passthrough)', () => {
    const res = result('@query:Demo__batch_get_x', { a: 1 });
    expect(res.data).toEqual({ a: 1 });
  });

  it('near-miss prefix (findPages_custom) is NOT routed as findPage', () => {
    const res = result('@query:NopCodeX__findPages_custom', { filter_name: 'x' });
    expect(res.data).toEqual({ filter_name: 'x' });
  });
});

describe('route: /r/ crud envelope strip', () => {
  it('strips pagination/page/perPage/sort/filters/selection, keeps url-bound business params', () => {
    const res = result('/r/NopCodeSymbol__searchSymbols?indexId=nop-code-e2e&query=Biz', {
      query: { filter_query: 'Biz' },
      pagination: { currentPage: 1, pageSize: 10 },
      page: '1',
      perPage: '10',
      sort: {},
      filters: {},
      selection: [],
      indexId: '',
    });
    // URL 参数合并发生在剥离之前：query/indexId 以 URL 绑定值为准
    expect(res.data).toEqual({ indexId: 'nop-code-e2e', query: 'Biz' });
  });

  it('keeps plain business payloads untouched', () => {
    const res = result('/r/LoginApi__login', {
      principalId: 'nop',
      principalSecret: '123',
      loginType: 1,
    });
    expect(res.data).toEqual({ principalId: 'nop', principalSecret: '123', loginType: 1 });
  });
});

describe('provider operations pass through without stdOp transform', () => {
  it('@query:PageProvider__getPage keeps {path} payload verbatim (camelCase method has no underscore head)', () => {
    const res = result('@query:PageProvider__getPage', {
      path: '/nop/auth/pages/NopAuthUser/main.page.yaml',
    });
    expect(res.url).toBe('/r/PageProvider__getPage');
    expect(res.data).toEqual({ path: '/nop/auth/pages/NopAuthUser/main.page.yaml' });
  });

  it('@query:DictProvider__getDict keeps {dictName} payload verbatim', () => {
    const res = result('@query:DictProvider__getDict', { dictName: 'auth/gender' });
    expect(res.url).toBe('/r/DictProvider__getDict');
    expect(res.data).toEqual({ dictName: 'auth/gender' });
  });
});
