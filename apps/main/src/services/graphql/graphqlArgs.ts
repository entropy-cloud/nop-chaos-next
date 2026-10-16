import type { GraphQLRequestOptions } from './types';
import { mergeFilter, toArray, toFilter, toOrderBy } from './graphqlFilter';

export interface ArgumentDefinition {
  name: string;
  type: string;
  builder?: (
    data: Record<string, unknown>,
    arg: ArgumentDefinition,
    options: GraphQLRequestOptions,
  ) => unknown;
}

function isPlainObject(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

function isArray(value: unknown): value is unknown[] {
  return Array.isArray(value);
}

function isSpecialVarName(name: string) {
  return name.startsWith('__') || name.startsWith('@') || name.startsWith('v_');
}

function getGraphQLSelection(options: GraphQLRequestOptions) {
  return options['gql:selection'];
}

function guessType(value: unknown) {
  if (typeof value === 'string') {
    return 'String';
  }

  if (typeof value === 'number') {
    return Number.isInteger(value) ? 'Int' : 'Float';
  }

  if (typeof value === 'boolean') {
    return 'Boolean';
  }

  if (isPlainObject(value)) {
    return 'Map';
  }

  if (isArray(value)) {
    return '[String]';
  }

  return 'String';
}

function argString(data: Record<string, unknown>, arg: ArgumentDefinition) {
  const value = data[arg.name];
  return value == null ? null : String(value);
}

function argBoolean(data: Record<string, unknown>, arg: ArgumentDefinition) {
  const value = data[arg.name];

  if (value == null) {
    return null;
  }

  if (value === 'false' || value === 'n' || value === '0' || value === 'N') {
    return false;
  }

  return Boolean(value);
}

function argInt(data: Record<string, unknown>, arg: ArgumentDefinition) {
  const value = data[arg.name];
  return value == null ? null : parseInt(String(value), 10);
}

function argFloat(data: Record<string, unknown>, arg: ArgumentDefinition) {
  const value = data[arg.name];
  return value == null ? null : parseFloat(String(value));
}

function argMap(data: Record<string, unknown>, arg: ArgumentDefinition) {
  return data[arg.name];
}

function argStringList(data: Record<string, unknown>, arg: ArgumentDefinition) {
  const value = data[arg.name];

  if (value == null) {
    return null;
  }

  return typeof value === 'string' ? value.split(',') : value;
}

function argMapList(data: Record<string, unknown>, arg: ArgumentDefinition) {
  return data[arg.name];
}

function argValue(data: Record<string, unknown>, arg: ArgumentDefinition) {
  return data[arg.name];
}

// flux 模式的 CRUD loadAction 会把 queryForm 原始字段名（filter_X__op）整体放进
// data.query（scope 投影 includeScope:'*'），与顶层 filter_* 等价。
// 这里对 data.query 内部嵌套的 filter_* 键做同样的 TreeBean 转换并从 query 中移除，
// 保证到达后端的结构与顶层 filter_* 一致（query.filter + 无残留 filter_* 键）。
// 与 apps/main/src/services/nopRpcResolver.ts 的 normalizeNestedFilters 保持同步。

function normalizeNestedFilters(
  query: Record<string, unknown>,
  options: GraphQLRequestOptions,
): Record<string, unknown> | undefined {
  // options.filter（显式附加过滤）只在顶层 toFilter 中合并一次，避免嵌套转换时重复
  const nestedOptions = { ...options, filter: undefined };
  const nested = toFilter(query, nestedOptions);
  if (nested) {
    for (const key of Object.keys(query)) {
      if (key.startsWith('filter_')) {
        delete query[key];
      }
    }
  }
  return nested;
}

function argQuery(
  data: Record<string, unknown>,
  _arg: ArgumentDefinition,
  options: GraphQLRequestOptions,
) {
  const sourceQuery = isPlainObject(data.query) ? data.query : {};
  const query: Record<string, unknown> = { ...sourceQuery };

  const nestedFilter = normalizeNestedFilters(query, options);
  query.limit = query.limit ?? data.limit ?? data.pageSize ?? data.perPage ?? 0;

  const limit = typeof query.limit === 'number' ? query.limit : Number(query.limit || 0);
  const page = typeof data.page === 'number' ? data.page : Number(data.page || 0);

  query.offset = query.offset ?? data.offset ?? (limit > 0 && page > 0 ? limit * (page - 1) : 0);
  query.orderBy = query.orderBy ?? toOrderBy(data.orderBy ?? data.orderField, data.orderDir);
  query.filter = mergeFilter(query.filter, mergeFilter(nestedFilter, toFilter(data, options)));
  query.cursor = query.cursor ?? data.cursor;
  query.timeout = query.timeout ?? data.timeout;

  return query;
}

function argDataMap(
  data: Record<string, unknown>,
  _arg?: ArgumentDefinition,
  _options?: GraphQLRequestOptions,
) {
  const nextValue: Record<string, unknown> = {};

  for (const [key, value] of Object.entries(data)) {
    if (isSpecialVarName(key)) {
      continue;
    }

    nextValue[key] = value;
  }

  return nextValue;
}

export const defaultArgBuilders: Record<string, ArgumentDefinition['builder']> = {
  String: argString,
  Boolean: argBoolean,
  Int: argInt,
  Float: argFloat,
  Map: argMap,
  '[String]': argStringList,
  '[Map]': argMapList,
  QueryBeanInput: argQuery,
};

export function normalizePickerLoadOptions(
  data: Record<string, unknown>,
  options: GraphQLRequestOptions,
  operationName: string,
) {
  if (operationName !== 'findPage' || data.op !== 'loadOptions') {
    return {
      data,
      selection: getGraphQLSelection(options),
    };
  }

  const values = toArray(data.value, options.delimiter);

  return {
    data: {
      [`filter_${options.valueField || 'id'}__in`]: values,
    },
    selection: `items{${options.valueField || 'id'},${options.labelField || 'id'}}`,
  };
}

export function guessDefinition(data: Record<string, unknown>) {
  return {
    arguments: Object.entries(data)
      .filter(([key]) => !isSpecialVarName(key))
      .map(([key, value]) => ({ name: key, type: guessType(value) })),
  };
}

export function guessExtArgDefinitions(data: Record<string, unknown>) {
  return Object.entries(data)
    .filter(([key]) => key.startsWith('v_'))
    .map(([key, value]) => ({ name: key, type: guessType(value) }));
}

export function buildGraphQLVariables(
  data: Record<string, unknown>,
  args: ArgumentDefinition[],
  options: GraphQLRequestOptions,
) {
  const variables: Record<string, unknown> = {};

  for (const arg of args) {
    const builder = arg.builder || defaultArgBuilders[arg.type] || argValue;
    variables[arg.name] = builder(data, arg, options);
  }

  return variables;
}

export function buildGraphQLQuery(
  opType: 'query' | 'mutation' | 'subscription',
  action: string,
  selection: string | undefined,
  args: ArgumentDefinition[],
) {
  let query = `${opType} ${action}`;

  if (args.length > 0) {
    query += `(${args.map((arg) => `$${arg.name}:${arg.type}`).join(',')})`;
  }

  query += `{\n${action}(`;

  if (args.length > 0) {
    query += args.map((arg) => `${arg.name}:$${arg.name}`).join(',');
  }

  query += ')';

  if (selection) {
    query += `{\n${selection}\n}`;
  }

  query += '\n}';
  return query;
}

export interface OperationDefinition {
  arguments: ArgumentDefinition[];
}

export const operationRegistry: Record<string, OperationDefinition> = {
  get: {
    arguments: [
      { name: 'id', type: 'String', builder: argString },
      { name: 'ignoreUnknown', type: 'Boolean', builder: argBoolean },
    ],
  },
  findPage: {
    arguments: [{ name: 'query', type: 'QueryBeanInput', builder: argQuery }],
  },
  findList: {
    arguments: [{ name: 'query', type: 'QueryBeanInput', builder: argQuery }],
  },
  findFirst: {
    arguments: [{ name: 'query', type: 'QueryBeanInput', builder: argQuery }],
  },
  update: {
    arguments: [{ name: 'data', type: 'Map', builder: argDataMap }],
  },
  save: {
    arguments: [{ name: 'data', type: 'Map', builder: argDataMap }],
  },
  saveOrUpdate: {
    arguments: [{ name: 'data', type: 'Map', builder: argDataMap }],
  },
  upsert: {
    arguments: [{ name: 'data', type: 'Map', builder: argDataMap }],
  },
  copyForNew: {
    arguments: [{ name: 'data', type: 'Map', builder: argDataMap }],
  },
  delete: {
    arguments: [{ name: 'id', type: 'String', builder: argString }],
  },
  batchGet: {
    arguments: [{ name: 'ids', type: '[String]', builder: argStringList }],
  },
  batchDelete: {
    arguments: [{ name: 'ids', type: '[String]', builder: argStringList }],
  },
  batchModify: {
    arguments: [
      { name: 'data', type: '[Map]', builder: argMapList },
      { name: 'delIds', type: '[String]', builder: argStringList },
    ],
  },
};

export function getOperationName(action: string) {
  // 业务方法名可能给标准操作名加自定义前后缀，两段式切分后按 `_` 分隔段识别：
  //   deleted_findPage / active_findPage —— CrudBizModel/生成物里的 findPage 家族（平台自身约定）
  //   findPage_ext / findPage_self       —— 文档里给出的自定义变体写法
  // 规则：精确命中 > 尾段命中 > 首段命中；中段不参与，避免 batch_get_x 之类把 get 误判。
  // 与 apps/main/src/services/nopRpcResolver.ts 的 getStdOpName 保持同步。
  const method = action.includes('__') ? action.slice(action.indexOf('__') + 2) : action;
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
