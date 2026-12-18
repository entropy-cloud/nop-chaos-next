/**
 * REST RPC 请求解析器。
 *
 * 处理 @query: / @mutation: / /r/ 前缀 URL 的参数变换。
 * 变换逻辑与 ./graphql/graphqlArgs.ts 的 operationRegistry + argBuilder 设计同构
 * （两者都源自 nop 后端统一的 TreeBean 查询语义），
 * 但输出 REST RPC 格式（/r/OperationName）而非 GraphQL。
 *
 *   @query:NopAuthUser__findPage?page=1&perPage=10  → POST /r/NopAuthUser__findPage
 *   /r/NopAuthUser__findPage?page=1&perPage=10       → POST /r/NopAuthUser__findPage
 */

export interface NopRpcResolution {
  url: string;
  method: string;
  data: unknown;
  operationName?: string;
  selection?: string;
}

// ── 工具函数 ──

function isPlainObject(v: unknown): v is Record<string, unknown> {
  return typeof v === 'object' && v !== null && !Array.isArray(v);
}

function isSpecialKey(key: string): boolean {
  return key.startsWith('__') || key.startsWith('@') || key.startsWith('v_');
}

// ── 递归过滤 __/@/v_ 前缀的键；顶层 $ 前缀为运行时系统参数（如 $form），一并过滤 ──
// 内嵌的 $ 前缀（如 query.filter 中的 TreeBean 结构键 $body/$type）是业务数据结构，不处理。

function removeSpecialKeys(data: unknown): unknown {
  return removeSpecialKeysAtLevel(data, true);
}

function removeSpecialKeysAtLevel(data: unknown, isTopLevel: boolean): unknown {
  if (Array.isArray(data)) return data.map((value) => removeSpecialKeysAtLevel(value, false));
  if (!isPlainObject(data)) return data;
  const result: Record<string, unknown> = {};
  for (const [key, value] of Object.entries(data)) {
    if (isSpecialKey(key)) continue;
    if (isTopLevel && key.startsWith('$')) continue;
    result[key] = removeSpecialKeysAtLevel(value, false);
  }
  return result;
}

// ── 标准操作名提取 ──

function getStdOpName(full: string): string {
  // 业务方法名可能给标准操作名加自定义前后缀，两段式切分后要按 `_` 分隔段识别：
  //   deleted_findPage —— CrudBizModel 的 deleted_findPage(query)，就是 findPage 家族
  //   findPage_symbols —— findPage 的变体，方法名自带下划线
  // 规则：精确命中 > 尾段命中 > 首段命中；中段不参与，避免 batch_get_x 之类把 get 误判。
  const method = full.includes('__') ? full.slice(full.indexOf('__') + 2) : full;
  if (operationRegistry[method]) return method;

  const lastSep = method.lastIndexOf('_');
  if (lastSep > 0) {
    const tail = method.slice(lastSep + 1);
    if (operationRegistry[tail]) return tail;
  }

  const firstSep = method.indexOf('_');
  if (firstSep > 0) {
    const head = method.slice(0, firstSep);
    if (operationRegistry[head]) return head;
  }

  return method;
}

// ── Builder ──

type ArgBuilder = (data: Record<string, unknown>, arg: OperationArgDef) => unknown;

interface OperationArgDef {
  name: string;
  type: string;
  builder?: ArgBuilder;
}

interface OperationDef {
  arguments: OperationArgDef[];
}

const builders = {
  argString(data: Record<string, unknown>, arg: OperationArgDef): unknown {
    const v = data[arg.name];
    return v == null ? null : String(v);
  },
  argBoolean(data: Record<string, unknown>, arg: OperationArgDef): unknown {
    const v = data[arg.name];
    if (v == null) return null;
    if (v === 'false' || v === 'n' || v === '0' || v === 'N') return false;
    return Boolean(v);
  },
  argInt(data: Record<string, unknown>, arg: OperationArgDef): unknown {
    const v = data[arg.name];
    return v == null ? null : parseInt(String(v), 10);
  },
  argFloat(data: Record<string, unknown>, arg: OperationArgDef): unknown {
    const v = data[arg.name];
    return v == null ? null : parseFloat(String(v));
  },
  argMap(data: Record<string, unknown>, arg: OperationArgDef): unknown {
    return data[arg.name];
  },
  argDataMap(data: Record<string, unknown>, _arg: OperationArgDef): unknown {
    // save/update: 直接返回整个 data（特殊键已在入口统一过滤）
    return stripCrudSelection(data);
  },
  argValue(data: Record<string, unknown>, arg: OperationArgDef): unknown {
    return data[arg.name];
  },
  argStringList(data: Record<string, unknown>, arg: OperationArgDef): unknown {
    const v = data[arg.name];
    if (v == null) return null;
    return typeof v === 'string' ? v.split(',') : v;
  },
};

// ── toOrderBy / toFilter / mergeFilter（同 ./graphql/graphqlFilter.ts 逻辑） ──

function toOrderBy(field: unknown, dir: unknown): unknown {
  if (field == null || typeof field !== 'string' || !field) return undefined;
  const name = field.endsWith('_label') ? field.slice(0, -6) : field;
  return [{ name, desc: dir === 'desc' }];
}

function toFilter(data: Record<string, unknown>): Record<string, unknown> | undefined {
  const body: Record<string, unknown>[] = [];
  for (const [key, raw] of Object.entries(data)) {
    if (!key.startsWith('filter_')) continue;
    let name = key.slice(7);
    let op = 'eq';
    const pos = name.lastIndexOf('__');
    if (pos > 0) {
      op = name.slice(pos + 2);
      name = name.slice(0, pos);
    }
    if (raw == null || raw === '') continue;
    let value: unknown = raw;
    if (value === '__empty') value = '';
    else if (value === '__null') value = null;
    let min: unknown;
    let max: unknown;
    if (op.startsWith('between') && value != null) {
      const r = Array.isArray(value) ? value : String(value).split(',');
      min = r[0];
      max = r[1];
      value = undefined;
    }
    body.push({ $type: op, name, value, min, max });
  }
  if (body.length === 0) return undefined;
  return { $type: 'and', $body: body };
}

function mergeFilter(a: unknown, b: unknown): unknown {
  if (!a) return b;
  if (!b) return a;
  return { $type: 'and', $body: [a, b] };
}

// ── argQuery：findPage/findList/findFirst ──

// flux 模式的 CRUD loadAction 会把 queryForm 原始字段名（filter_X__op）整体放进
// data.query（scope 投影 includeScope:'*'），与顶层 filter_* 等价。
// 这里对 data.query 内部嵌套的 filter_* 键做同样的 TreeBean 转换并从 query 中移除，
// 保证到达后端的结构与顶层 filter_* 一致（query.filter + 无残留 filter_* 键）。

function normalizeNestedFilters(
  query: Record<string, unknown>,
): Record<string, unknown> | undefined {
  const nested = toFilter(query);
  if (nested) {
    for (const key of Object.keys(query)) {
      if (key.startsWith('filter_')) {
        delete query[key];
      }
    }
  }
  return nested;
}

function argQuery(data: Record<string, unknown>, _arg: OperationArgDef): unknown {
  const q: Record<string, unknown> = { ...(isPlainObject(data.query) ? data.query : {}) };
  const nestedFilter = normalizeNestedFilters(q);
  const rawLimit = q.limit ?? data.limit ?? data.pageSize ?? data.perPage ?? 0;
  q.limit = typeof rawLimit === 'number' ? rawLimit : Number(rawLimit) || 0;
  const pg = typeof data.page === 'number' ? data.page : Number(data.page || 0);
  const limit = q.limit as number;
  q.offset = q.offset ?? data.offset ?? (limit > 0 && pg > 0 ? limit * (pg - 1) : 0);
  q.orderBy = q.orderBy ?? toOrderBy(data.orderBy ?? data.orderField, data.orderDir);
  q.filter = mergeFilter(q.filter, mergeFilter(nestedFilter, toFilter(data)));
  q.cursor = q.cursor ?? data.cursor;
  q.timeout = q.timeout ?? data.timeout;
  return q;
}

// ── 默认 Builder 映射表（按 arg.type 查找） ──

const defaultArgBuilders: Record<string, ArgBuilder> = {
  String: builders.argString,
  Boolean: builders.argBoolean,
  Int: builders.argInt,
  Float: builders.argFloat,
  Map: builders.argMap,
  '[String]': builders.argStringList,
  '[Map]': builders.argMap,
  QueryBeanInput: (d, a) => argQuery(d, a),
};

// ── 操作注册表 ──

const operationRegistry: Record<string, OperationDef> = {
  get: {
    arguments: [
      { name: 'id', type: 'String' },
      { name: 'ignoreUnknown', type: 'Boolean' },
    ],
  },
  findPage: { arguments: [{ name: 'query', type: 'QueryBeanInput' }] },
  findList: { arguments: [{ name: 'query', type: 'QueryBeanInput' }] },
  findFirst: { arguments: [{ name: 'query', type: 'QueryBeanInput' }] },
  save: { arguments: [{ name: 'data', type: 'Map', builder: builders.argDataMap }] },
  update: { arguments: [{ name: 'data', type: 'Map', builder: builders.argDataMap }] },
  saveOrUpdate: { arguments: [{ name: 'data', type: 'Map', builder: builders.argDataMap }] },
  upsert: { arguments: [{ name: 'data', type: 'Map', builder: builders.argDataMap }] },
  copyForNew: { arguments: [{ name: 'data', type: 'Map', builder: builders.argDataMap }] },
  delete: { arguments: [{ name: 'id', type: 'String' }] },
  batchGet: { arguments: [{ name: 'ids', type: '[String]' }] },
  batchDelete: { arguments: [{ name: 'ids', type: '[String]' }] },
  batchModify: {
    arguments: [
      { name: 'data', type: '[Map]' },
      { name: 'delIds', type: '[String]' },
    ],
  },
  logout: { arguments: [{ name: 'accessToken', type: 'String' }] },
};

// ── /r/ 直发的 crud 信封剥离 ──

// flux crud loadAction 会把分页/排序/筛选的运行时信封键塞进请求体；
// /r/ 直发自定义方法只声明业务参数，这些键到后端会报 unknown-operation-arg。
// 注意不剥 query/limit/offset/orderBy——它们可能是合法业务参数名，
// 且 URL 上的同名参数在合并时已覆盖信封值。
// flux crud loadAction 会把分页/排序/筛选的运行时信封键塞进请求体；
// /r/ 直发自定义方法只声明业务参数，这些键到后端会报 unknown-operation-arg。
// 注意不剥 query/limit/offset/orderBy——它们可能是合法业务参数名，
// 且 URL 上的同名参数在合并时已覆盖信封值。
// 也不无条件剥 page/perPage：crud 信封的分页只以 pagination/__autoPagination 形态出现
// （见 flux crud-renderer-state buildEnvelope），裸 page 是 mall 等业务 API 的
// 必填业务参数（ApiRequest 顶层分页字段），剥掉会导致 field-null-arg。
const CRUD_ENVELOPE_KEYS: readonly string[] = ['pagination', 'sort', 'filters', 'selection'];

// crud 分页经宿主 api.params 合并后以裸 page/perPage 出现，仅与信封键共存时才是运行时残留；
// 业务页面只发 page/pageSize 时不得剥离
const CRUD_PAGINATION_ALIAS_KEYS: readonly string[] = ['page', 'perPage'];

function stripCrudEnvelope(data: Record<string, unknown>): Record<string, unknown> {
  const isCrudEnvelope = CRUD_ENVELOPE_KEYS.some((key) => key in data);
  const result: Record<string, unknown> = {};
  for (const [key, value] of Object.entries(data)) {
    if (CRUD_ENVELOPE_KEYS.includes(key)) continue;
    if (isCrudEnvelope && CRUD_PAGINATION_ALIAS_KEYS.includes(key)) continue;
    result[key] = value;
  }
  return result;
}

// ── CRUD 表格勾选态剥离 ──
//
// crud 的 checkbox selection 写在 crud scope 的 `ids` 键上（批量动作 ${ids} 即绑它）。
// crud renderer 会把 dispatch scope 覆盖为 crud 虚拟作用域，而表单弹窗的
// submitAction 默认 includeScope:'*'（见 flux-web.xlib NormalizeApi），
// 于是 `ids` 混进 save/update 的提交体——后端 ObjMetaBasedValidator 按
// unknown-prop 拒绝，表现为弹窗点确定后不关闭、保存静默失败。
//
// save/update 注册参数只有 data 一项（见 operationRegistry），`ids` 对它们永远是
// 运行时残留而非业务字段；而 batchGet/batchDelete 走 argStringList，按名取值，
// 不经过这里，所以剥掉它不影响批量操作。
const CRUD_SELECTION_KEYS: readonly string[] = ['ids'];

function stripCrudSelection(data: Record<string, unknown>): Record<string, unknown> {
  const result: Record<string, unknown> = {};
  for (const [key, value] of Object.entries(data)) {
    if (CRUD_SELECTION_KEYS.includes(key)) continue;
    result[key] = value;
  }
  return result;
}

// ── RPC 参数构建 ──

function buildRpcParams(
  data: Record<string, unknown>,
  operationName: string,
): Record<string, unknown> {
  const stdOp = getStdOpName(operationName);
  const def = operationRegistry[stdOp];
  if (!def) return data;

  const params: Record<string, unknown> = {};
  for (const arg of def.arguments) {
    const builder = arg.builder || defaultArgBuilders[arg.type] || builders.argValue;
    params[arg.name] = builder(data, arg);
  }
  return params;
}

// ── URL 参数提取 ──

// Nop 页面沿用 AMIS 时代的 `$name` / `$form.field` scope 简写（如
// `@mutation:X__op?id=$id`）。flux 表达式使用 `${...}`，不会展开裸 `$name`；
// 在解析 RPC URL 前按当前派发 scope 展开，未命中的占位符原样保留。
function readScopePath(data: Record<string, unknown>, path: string): unknown {
  let current: unknown = data;
  for (const [index, segment] of path.split('.').entries()) {
    if (current === null || typeof current !== 'object') return undefined;
    const record = current as Record<string, unknown>;
    // 派发 scope 的运行时状态以 `$` 前缀暴露（$form/$scope），页面占位符写
    // `$form.key` 时正则捕获的是 `form.key`，首段需先试 `$form`。
    const key = index === 0 && `$${segment}` in record ? `$${segment}` : segment;
    current = record[key];
  }
  return current;
}

function expandDollarParams(rawUrl: string, rawData: unknown): string {
  if (!isPlainObject(rawData)) return rawUrl;
  return rawUrl.replace(/\$([A-Za-z_][A-Za-z0-9_.]*)/g, (match, path: string) => {
    const value = readScopePath(rawData as Record<string, unknown>, path);
    if (value === undefined || value === null) return match;
    if (Array.isArray(value)) return encodeURIComponent(value.map(String).join(','));
    if (typeof value === 'object') return match;
    return encodeURIComponent(String(value));
  });
}

function extractUrlParams(rawUrl: string): {
  params: Record<string, string>;
  selection: string | undefined;
} {
  const qIdx = rawUrl.indexOf('?');
  if (qIdx < 0) return { params: {}, selection: undefined };
  const sp = new URLSearchParams(rawUrl.slice(qIdx));
  const params: Record<string, string> = {};
  let selection: string | undefined;
  for (const [k, v] of sp) {
    if (k === '@selection') selection = v;
    else params[k] = v;
  }
  return { params, selection };
}

// ── 主入口 ──

// ── selection 编码 ──

/**
 * 已存在的百分号转义（%XX）。服务端 WebPageHelper.fixPage 会把页面模板里 @query: URL 的
 * 换行/缩进预转义成 %0A/%20（amis 不允许 URL 含空格/回车），而其它字符（`{}`、`:`、`,`）
 * 保持原样。所以不能整体再 encodeURIComponent（会把 % 二次编码成 %25），也不能原样透传
 * （`{}` 等会进入 URI 被 HTTP 层拒绝）；必须逐段处理：已有转义原样保留，其余按 URL 规则编码一次。
 */
const SELECTION_ESCAPE_RE = /%[0-9A-Fa-f]{2}/g;

function encodeSelectionOnce(sel: string): string {
  let out = '';
  let last = 0;
  for (const match of sel.matchAll(SELECTION_ESCAPE_RE)) {
    out += encodeURIComponent(sel.slice(last, match.index));
    out += match[0];
    last = match.index + match[0].length;
  }
  return out + encodeURIComponent(sel.slice(last));
}

export function resolveNopRpcUrl(
  rawUrl: string,
  rawData: unknown,
  selection?: string,
  explicitDataKeys?: string[],
  scopeData?: unknown,
): NopRpcResolution | null {
  const expandedUrl = expandDollarParams(rawUrl, scopeData ?? rawData);
  const nopMatch = expandedUrl.match(/^@[a-zA-Z]+:([^/?]+)(?:\/([^?]+))?/);
  const rpcMatch = !nopMatch ? expandedUrl.match(/^\/r\/([A-Z][A-Za-z0-9_]+)(?:\?|$)/) : null;
  if (!nopMatch && !rpcMatch) return null;

  const isQueryOrMutation = !!nopMatch;
  const prefix = nopMatch ? expandedUrl.substring(0, expandedUrl.indexOf(':')) : undefined;
  const operationName = nopMatch ? nopMatch[1] : rpcMatch![1];
  const urlSel = nopMatch ? nopMatch[2] : undefined;
  const { params: urlParams, selection: urlSelection } = extractUrlParams(expandedUrl);

  // 合并 rawData 和 URL 查询参数
  let data = rawData;
  if (Object.keys(urlParams).length > 0) {
    data = isPlainObject(data) ? { ...(data as Record<string, unknown>), ...urlParams } : urlParams;
  }

  if (isPlainObject(data)) {
    // 统一先过滤 __/@/v_ 前缀的运行时参数（递归）
    const cleaned = removeSpecialKeys(data as Record<string, unknown>);

    if (isQueryOrMutation) {
      // 注册的标准 CRUD 操作（含 deleted_findPage 这类 findPage 家族）：按
      // operationRegistry 只提交声明参数，crud 运行时信封随之被消化
      data = buildRpcParams(cleaned as Record<string, unknown>, operationName);
      if (prefix === '@mutation' && !operationRegistry[getStdOpName(operationName)]) {
        const hasUrlParams = Object.keys(urlParams).length > 0;
        if (hasUrlParams) {
          // URL 命名参数是作者显式声明的操作参数（如 ?workOrderId=$id）。
          // 行内动作会把整个派发 scope 并入 data，后端按命名参数校验会逐一
          // 拒绝；但表单提交的显式 data（如 assignedToId）必须保留。
          // explicitDataKeys 由 flux 请求准备层携带：
          //   []        = 无显式 data → 只发 URL 参数
          //   ['a','b'] = 显式 data 的键 → URL 参数 + 这些键（URL 优先）
          //   undefined = 显式 data 为非对象表达式 → 保留合并载荷（兼容）
          const payload: Record<string, unknown> = { ...urlParams };
          if (explicitDataKeys === undefined) {
            Object.assign(payload, cleaned as Record<string, unknown>, urlParams);
          } else {
            for (const key of explicitDataKeys) {
              if (!(key in urlParams) && key in (cleaned as Record<string, unknown>)) {
                payload[key] = (cleaned as Record<string, unknown>)[key];
              }
            }
          }
          data = payload;
        } else {
          data = { data: cleaned };
        }
      }
    } else {
      // /r/ 直发路径：过滤特殊键 + 剥离 crud 运行时信封，业务参数按名直传
      data = stripCrudEnvelope(cleaned as Record<string, unknown>);
    }
  }

  // 构建最终 URL（selection 优先级：显式参数 > URL path > URL ?@selection=）
  // selection 里可能已经含有服务端 fixPage 预转义的 %XX，统一用 encodeSelectionOnce
  // 编码一次（保留既有转义，避免 %0A → %250A 的二次编码），否则后端 selection 解析报
  // scan-invalid-var；同时把裸 `{}`/`:` 等编码掉，否则 HTTP 层直接 400。
  const sel = selection || urlSel || urlSelection;
  let url = '/r/' + operationName;
  if (sel) {
    url += '?' + encodeURIComponent('@selection') + '=' + encodeSelectionOnce(sel);
  }

  return { url, method: 'POST', data, operationName, selection: sel };
}
