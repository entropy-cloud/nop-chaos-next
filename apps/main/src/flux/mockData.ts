import type { ApiResponse } from '@nop-chaos/flux';
import { isMockEnabled } from '../config/env';
import { resolveNopRpcUrl } from '../services/nopRpcResolver';

// flux 标准 CRUD 实测页（flux-nop-auth-user）的 mock 数据层。
// 仅 isMockEnabled() 时生效：dev:mock（无 Java 后端）下让页面的增删改查/批量/启停/重置密码
// 全部可操作。匹配发生在 nopRpcResolver 解析之后（stdOp 变换后的 QueryBean 语义），
// 未命中的端点返回 null 由调用方走真实链路。

interface MockUserRow {
  id: string;
  userId: string;
  userName: string;
  nickName: string;
  dept: { deptName: string };
  deptId: string;
  gender: number;
  gender_label: string;
  phone: string;
  userType: number;
  userType_label: string;
  status: number;
  status_label: string;
  email: string;
  openId: string;
  expireAt: string | null;
  changePwdAtLogin: number;
  tenantId: string;
  tenantId_label: string;
  idType: string;
  idNbr: string;
  birthday: string | null;
  workNo: string;
  position: { name: string } | null;
  positionId: string | null;
  telephone: string;
  remark: string;
  createdBy: string;
  createTime: string;
  updatedBy: string;
  updateTime: string;
}

const GENDER_LABELS: Record<number, string> = { 1: '男', 2: '女' };
const USER_TYPE_LABELS: Record<number, string> = { 1: '普通用户', 2: '管理员' };
const STATUS_LABELS: Record<number, string> = { 1: '启用', 0: '禁用' };

// 行形态与后端 NopAuthDept__findList 一致（value:id,label:deptName 映射键）。
// 必须先于 mockUsers 声明：种子数据的 label 回填要按部门 id 查名称。
const MOCK_DEPTS: Array<{
  id: string;
  deptName: string;
  children?: Array<{ id: string; deptName: string; children?: unknown[] }>;
}> = [
  {
    id: '1',
    deptName: '总公司',
    children: [
      { id: '10', deptName: '研发部', children: [] },
      { id: '20', deptName: '产品部', children: [] },
      { id: '30', deptName: '职能部', children: [] },
    ],
  },
];

function applyRowLabels(row: MockUserRow): MockUserRow {
  row.gender_label = GENDER_LABELS[row.gender] ?? '';
  row.userType_label = USER_TYPE_LABELS[row.userType] ?? '';
  row.status_label = STATUS_LABELS[row.status] ?? '';
  const deptName = MOCK_DEPTS.flatMap((d) => [d, ...(d.children ?? [])]).find(
    (d) => d.id === row.deptId,
  )?.deptName;
  if (deptName) row.dept = { deptName };
  return row;
}

let userSeq = 100;
const mockUsers: MockUserRow[] = [
  {
    id: '1',
    userId: '1',
    userName: 'alice',
    nickName: 'Alice',
    dept: { deptName: '研发部' },
    deptId: '10',
    gender: 1,
    gender_label: '男',
    phone: '13800000001',
    userType: 1,
    userType_label: '普通用户',
    status: 1,
    status_label: '启用',
    email: 'alice@example.com',
    openId: 'open-alice',
    expireAt: null,
    changePwdAtLogin: 0,
    tenantId: '0',
    tenantId_label: '默认租户',
    idType: '身份证',
    idNbr: '110101199001010011',
    birthday: '1990-01-01',
    workNo: 'W0001',
    position: { name: '工程师' },
    positionId: 'p1',
    telephone: '',
    remark: '标准 CRUD 实测数据',
    createdBy: 'nop',
    createTime: '2026-01-01 08:00:00',
    updatedBy: 'nop',
    updateTime: '2026-01-02 09:00:00',
  },
  {
    id: '2',
    userId: '2',
    userName: 'bob',
    nickName: 'Bob',
    dept: { deptName: '研发部' },
    deptId: '10',
    gender: 2,
    gender_label: '女',
    phone: '13800000002',
    userType: 2,
    userType_label: '管理员',
    status: 0,
    status_label: '禁用',
    email: 'bob@example.com',
    openId: 'open-bob',
    expireAt: null,
    changePwdAtLogin: 1,
    tenantId: '0',
    tenantId_label: '默认租户',
    idType: '身份证',
    idNbr: '110101199202020022',
    birthday: '1992-02-02',
    workNo: 'W0002',
    position: { name: '测试' },
    positionId: 'p3',
    telephone: '021-66000002',
    remark: '',
    createdBy: 'nop',
    createTime: '2026-01-03 10:00:00',
    updatedBy: 'nop',
    updateTime: '2026-01-04 11:00:00',
  },
  {
    id: '3',
    userId: '3',
    userName: 'carol',
    nickName: 'Carol',
    dept: { deptName: '产品部' },
    deptId: '20',
    gender: 2,
    gender_label: '女',
    phone: '13800000003',
    userType: 1,
    userType_label: '普通用户',
    status: 1,
    status_label: '启用',
    email: 'carol@example.com',
    openId: 'open-carol',
    expireAt: '2027-12-31 23:59:59',
    changePwdAtLogin: 0,
    tenantId: '0',
    tenantId_label: '默认租户',
    idType: '护照',
    idNbr: 'E12345678',
    birthday: '1994-03-03',
    workNo: 'W0003',
    position: { name: '产品经理' },
    positionId: 'p2',
    telephone: '',
    remark: '',
    createdBy: 'nop',
    createTime: '2026-01-05 14:00:00',
    updatedBy: 'nop',
    updateTime: '2026-01-05 18:00:00',
  },
  {
    id: '4',
    userId: '4',
    userName: 'david',
    nickName: 'David',
    dept: { deptName: '研发部' },
    deptId: '10',
    gender: 1,
    gender_label: '男',
    phone: '13800000004',
    userType: 1,
    userType_label: '普通用户',
    status: 1,
    status_label: '启用',
    email: 'david@example.com',
    openId: 'open-david',
    expireAt: null,
    changePwdAtLogin: 0,
    tenantId: '0',
    tenantId_label: '默认租户',
    idType: '',
    idNbr: '',
    birthday: null,
    workNo: 'W0004',
    position: { name: '工程师' },
    positionId: 'p1',
    telephone: '',
    remark: '',
    createdBy: 'nop',
    createTime: '2026-01-06 09:30:00',
    updatedBy: 'nop',
    updateTime: '2026-01-06 09:30:00',
  },
  {
    id: '5',
    userId: '5',
    userName: 'erin',
    nickName: 'Erin',
    dept: { deptName: '产品部' },
    deptId: '20',
    gender: 2,
    gender_label: '女',
    phone: '13800000005',
    userType: 2,
    userType_label: '管理员',
    status: 1,
    status_label: '启用',
    email: 'erin@example.com',
    openId: 'open-erin',
    expireAt: null,
    changePwdAtLogin: 0,
    tenantId: '0',
    tenantId_label: '默认租户',
    idType: '',
    idNbr: '',
    birthday: null,
    workNo: 'W0005',
    position: null,
    positionId: null,
    telephone: '',
    remark: '',
    createdBy: 'nop',
    createTime: '2026-01-07 16:00:00',
    updatedBy: 'nop',
    updateTime: '2026-01-07 16:00:00',
  },
].map((row) => row as MockUserRow);

mockUsers.forEach(applyRowLabels);

const MOCK_POSITIONS = [
  { id: 'p1', positionId: 'p1', name: '工程师', createdBy: 'nop', remark: '' },
  { id: 'p2', positionId: 'p2', name: '产品经理', createdBy: 'nop', remark: '' },
  { id: 'p3', positionId: 'p3', name: '测试', createdBy: 'nop', remark: '' },
];

// value 用数字：与真实 DictProvider 一致；行数据的 gender/status 等也是数字，
// select 回显按值严格匹配，string/number 不一致会显示原始值而不是标签。
export const MOCK_FLUX_DICTS: Record<string, Array<{ label: string; value: number }>> = {
  'auth/gender': [
    { label: '男', value: 1 },
    { label: '女', value: 2 },
  ],
  'auth/user-status': [
    { label: '启用', value: 1 },
    { label: '禁用', value: 0 },
  ],
  'auth/user-type': [
    { label: '普通用户', value: 1 },
    { label: '管理员', value: 2 },
  ],
  'obj/NopAuthTenant': [{ label: '默认租户', value: 0 }],
};

function ok(data: unknown): ApiResponse<unknown> {
  return { status: 0, data, headers: {} } as ApiResponse<unknown>;
}

function readPath(row: Record<string, unknown>, path: string): unknown {
  return path
    .split('.')
    .reduce<unknown>(
      (acc, key) =>
        acc && typeof acc === 'object' ? (acc as Record<string, unknown>)[key] : undefined,
      row,
    );
}

interface FilterNode {
  $type?: string;
  $body?: FilterNode[];
  name?: string;
  value?: unknown;
}

function evalFilter(node: FilterNode | undefined, row: Record<string, unknown>): boolean {
  if (!node) return true;
  const type = node.$type;
  if (type === 'and') return (node.$body ?? []).every((child) => evalFilter(child, row));
  if (type === 'or') return (node.$body ?? []).some((child) => evalFilter(child, row));
  if (type === 'not') return !(node.$body ?? []).every((child) => evalFilter(child, row));
  const cell = readPath(row, String(node.name ?? ''));
  const raw = node.value;
  switch (type) {
    case 'contains':
      return String(cell ?? '')
        .toLowerCase()
        .includes(String(raw ?? '').toLowerCase());
    case 'eq':
      return String(cell ?? '') === String(raw ?? '');
    case 'ne':
      return String(cell ?? '') !== String(raw ?? '');
    case 'in': {
      const list = Array.isArray(raw) ? raw.map((v) => String(v)) : String(raw ?? '').split(',');
      return list.includes(String(cell ?? ''));
    }
    default:
      return true;
  }
}

function mockFindPage(query: Record<string, unknown> | undefined): ApiResponse<unknown> {
  const filter = query?.filter as FilterNode | undefined;
  const matched = mockUsers.filter((row) =>
    evalFilter(filter, row as unknown as Record<string, unknown>),
  );
  const orderBy = query?.orderBy as Array<{ name?: string; desc?: boolean }> | undefined;
  const sorted = orderBy?.length
    ? [...matched].sort((a, b) => {
        for (const order of orderBy) {
          if (!order?.name) continue;
          const av = readPath(a as unknown as Record<string, unknown>, order.name);
          const bv = readPath(b as unknown as Record<string, unknown>, order.name);
          const cmp = String(av ?? '').localeCompare(String(bv ?? ''), 'zh-CN');
          if (cmp !== 0) return order.desc ? -cmp : cmp;
        }
        return 0;
      })
    : matched;
  const limit = typeof query?.limit === 'number' && query.limit > 0 ? query.limit : 10;
  const offset = typeof query?.offset === 'number' ? query.offset : 0;
  const items = sorted.slice(offset, offset + limit);
  return ok({ total: sorted.length, page: limit > 0 ? Math.floor(offset / limit) + 1 : 1, items });
}

function findUser(id: unknown): MockUserRow | undefined {
  return mockUsers.find((row) => row.id === String(id));
}

function now(): string {
  return new Date().toISOString().slice(0, 19).replace('T', ' ');
}

function asIdList(value: unknown): string[] {
  if (Array.isArray(value)) return value.map((v) => String(v));
  return String(value ?? '')
    .split(',')
    .map((v) => v.trim())
    .filter(Boolean);
}

function tryMockUserRpc(path: string, body: Record<string, unknown>): ApiResponse<unknown> | null {
  switch (path) {
    case '/r/NopAuthUser__findPage':
      // mockFindPage 已返回完整 ApiResponse，不能再包一层信封
      return mockFindPage(body.query as Record<string, unknown> | undefined);
    case '/r/NopAuthUser__get': {
      const user = findUser(body.id);
      return user
        ? ok(user)
        : ({ status: -1, msg: '用户不存在', data: null, headers: {} } as ApiResponse<unknown>);
    }
    case '/r/NopAuthUser__save': {
      const data = (body.data ?? {}) as Record<string, unknown>;
      const existing = data.id ? findUser(data.id) : undefined;
      if (existing) {
        Object.assign(existing, data);
        applyRowLabels(existing);
        existing.updateTime = now();
        return ok(existing);
      }
      userSeq += 1;
      const created: MockUserRow = {
        id: String(userSeq),
        userId: String(userSeq),
        createdBy: 'nop',
        createTime: now(),
        updatedBy: 'nop',
        updateTime: now(),
        openId: `open-${String(data.userName ?? userSeq)}`,
        expireAt: null,
        changePwdAtLogin: 0,
        tenantId: String(data.tenantId ?? '0'),
        tenantId_label: '默认租户',
        idType: '',
        idNbr: '',
        birthday: null,
        workNo: '',
        position: null,
        positionId: null,
        telephone: '',
        remark: '',
        ...data,
      } as MockUserRow;
      mockUsers.push(applyRowLabels(created));
      return ok(created);
    }
    case '/r/NopAuthUser__update': {
      const user = findUser(body.id);
      if (!user) {
        return { status: -1, msg: '用户不存在', data: null, headers: {} } as ApiResponse<unknown>;
      }
      Object.assign(user, (body.data ?? {}) as Record<string, unknown>);
      applyRowLabels(user);
      user.updateTime = now();
      return ok(user);
    }
    case '/r/NopAuthUser__delete': {
      const index = mockUsers.findIndex((row) => row.id === String(body.id));
      if (index >= 0) mockUsers.splice(index, 1);
      return ok(null);
    }
    case '/r/NopAuthUser__batchDelete': {
      const ids = new Set(asIdList(body.ids));
      for (let i = mockUsers.length - 1; i >= 0; i--) {
        if (ids.has(mockUsers[i].id)) mockUsers.splice(i, 1);
      }
      return ok(null);
    }
    case '/r/NopAuthUser__resetUserPassword':
      return ok(null);
    case '/r/NopAuthUser__disableUser': {
      const user = mockUsers.find(
        (row) => row.userId === String(body.userId) || row.id === String(body.userId),
      );
      if (user) {
        user.status = 0;
        applyRowLabels(user);
      }
      return ok(null);
    }
    case '/r/NopAuthUser__enableUser': {
      const user = mockUsers.find(
        (row) => row.userId === String(body.userId) || row.id === String(body.userId),
      );
      if (user) {
        user.status = 1;
        applyRowLabels(user);
      }
      return ok(null);
    }
    default:
      return null;
  }
}

// 解析 @query:/ /r/: 形式的 flux RPC 并在命中 mock 端点时返回内存数据；
// 未命中（或非 mock 模式）返回 null，由调用方继续走真实链路。
export async function tryMockNopRpc(
  url: string,
  data?: unknown,
): Promise<ApiResponse<unknown> | null> {
  if (!isMockEnabled()) return null;
  const resolution = resolveNopRpcUrl(url, data ?? null);
  if (!resolution) return null;
  const path = resolution.url.split('?')[0];
  const body = (resolution.data ?? {}) as Record<string, unknown>;
  if (path.startsWith('/r/NopAuthUser__')) {
    return tryMockUserRpc(path, body);
  }
  switch (path) {
    case '/r/NopAuthDept__findList':
      return ok(MOCK_DEPTS);
    case '/r/NopAuthPosition__findPage':
      return ok({ total: MOCK_POSITIONS.length, page: 1, items: MOCK_POSITIONS });
    default:
      return null;
  }
}

export function getMockFluxDict(
  dictName: string,
): { name: string; options: Array<{ label: string; value: unknown }> } | null {
  if (!isMockEnabled()) return null;
  const options = MOCK_FLUX_DICTS[dictName];
  return options ? { name: dictName, options } : null;
}
