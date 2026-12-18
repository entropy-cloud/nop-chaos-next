import type {
  ApiResponse,
  DictBean,
  FluxApiRequest,
  FluxApiRequestContext,
  FluxRendererEnv,
  SchemaDiagnostic,
} from '@nop-chaos/flux';
import { applyPageTransformers, registerPageTransformer } from '@nop-chaos/extension-host';
import { toast } from '@nop-chaos/ui';
import i18n from '../config/i18n';
import { normalizeLanguageCode } from '../config/i18n/languages';
import { confirmInApp } from '../services/confirm';
import { nopRpcRequest } from '../services/http';
import { tryMockNopRpc } from './mockData';
import { withPageCache, withDictCache } from './cache';
import { recordFluxDebug, recordFluxDiagnostic } from './fluxDebug';
import { fetchFluxPage, fetchFluxDict } from './providers';

// ── Schema 兼容性转换 ──

/**
 * 上传动作：flux `input-file/input-image` 把待上传文件放在 action scope 的
 * `__uploadFileRef`（File）与 `__uploadFile`（名称/大小/类型元数据）。宿主 fetcher 据此
 * 判定"这是一次上传"，读取文件并发 multipart。
 */
function readUploadFile(ctx: FluxApiRequestContext): File | undefined {
  try {
    const own = (ctx.scope as unknown as { readOwn?: () => Record<string, unknown> })?.readOwn?.();
    const ref = own?.__uploadFileRef;
    if (typeof File !== 'undefined' && ref instanceof File) return ref;
    if (typeof Blob !== 'undefined' && ref instanceof Blob) {
      const name = (own?.__uploadFile as { name?: string } | undefined)?.name ?? 'file';
      return new File([ref], name);
    }
    return undefined;
  } catch {
    return undefined;
  }
}

/**
 * Nop 文件上传：把文件以 multipart 发到 `/f/upload`（`bizObjName`/`fieldName` 在 URL query），
 * 后端返回 `{value: 下载链接, filename}`。归一化为 flux 的 `UploadResultItem`（`{url,name}`），
 * 使字段值（默认 valueMode='url'）写入文件下载链接——`OrmFileComponent` 由该链接解码出 fileId。
 */
async function uploadToNop<T>(api: FluxApiRequest, file: File): Promise<ApiResponse<T>> {
  const form = new FormData();
  form.append('file', file, file.name);
  const resp = await nopRpcRequest<{ value?: string; filename?: string }>({
    url: api.url,
    method: api.method ?? 'post',
    data: form,
    headers: api.headers,
  });
  if (resp.status === 0 && resp.data) {
    const bean = resp.data;
    return { ...resp, data: { url: bean.value, name: bean.filename } as T } as ApiResponse<T>;
  }
  return resp as ApiResponse<T>;
}

function walkSchema(node: unknown, fn: (obj: Record<string, unknown>) => void): void {
  if (!node || typeof node !== 'object') return;
  if (Array.isArray(node)) {
    node.forEach((n) => walkSchema(n, fn));
    return;
  }
  const obj = node as Record<string, unknown>;
  fn(obj);
  for (const val of Object.values(obj)) walkSchema(val, fn);
}

// 可替换节点的遍历：fn 对每个对象子节点调用，返回新节点时**写回父容器**（数组/对象值原位替换），
// 并继续深入新节点的子树。ancestors 是外层节点的 type 链（root 本身不经过 fn）。
function walkSchemaReplace(
  node: unknown,
  fn: (obj: Record<string, unknown>, ancestors: string[]) => Record<string, unknown> | void,
  ancestors: string[] = [],
): void {
  if (Array.isArray(node)) {
    node.forEach((child, index) => {
      if (!child || typeof child !== 'object' || Array.isArray(child)) {
        walkSchemaReplace(child, fn, ancestors);
        return;
      }
      const record = child as Record<string, unknown>;
      const replaced = fn(record, ancestors) ?? record;
      node[index] = replaced;
      walkSchemaReplace(replaced, fn, ancestors);
    });
    return;
  }
  if (!node || typeof node !== 'object') return;
  const parent = node as Record<string, unknown>;
  const nodeType = typeof parent.type === 'string' ? parent.type : undefined;
  for (const [key, child] of Object.entries(parent)) {
    const childAncestors = nodeType ? [...ancestors, nodeType] : ancestors;
    if (!child || typeof child !== 'object' || Array.isArray(child)) {
      walkSchemaReplace(child, fn, childAncestors);
      continue;
    }
    const record = child as Record<string, unknown>;
    const replaced = fn(record, childAncestors) ?? record;
    parent[key] = replaced;
    walkSchemaReplace(replaced, fn, childAncestors);
  }
}

// 后端 XPL（GenLayoutTabs）生成 items[i].tab，但 TabsSchema 用 items[i].body，
// 在运行时统一转换，避免改后端 XPL（body 是 XPL 保留字）。
registerPageTransformer({
  id: 'flux:tabs-items-body',
  order: 50,
  transform: (schema) => {
    walkSchema(schema, (node) => {
      if (node.type === 'tabs' && Array.isArray(node.items)) {
        node.items.forEach((item: unknown) => {
          if (item && typeof item === 'object') {
            const o = item as Record<string, unknown>;
            if ('tab' in o && !('body' in o)) {
              o.body = o.tab;
              delete o.tab;
            }
          }
        });
      }
    });
    return schema;
  },
});

// ── GenPage 兼容转换：nop-entropy 后端（flux render-mode 的 GenPage 产物）沿用旧版
// 页面 JSON 语义的若干字段形态，flux 渲染器不支持或渲染退化。在宿主边界统一转换，
// 页面 JSON 保持原样。 ──

// 旧版页面 JSON 的展示型字段在 form 内是「label + 只读值」的表单项；flux 的这些 type 是
// 纯内容节点（text 走 ${} 模板，不吃 label/name），直接渲染会丢标签。包一层 label+value 结构。
const GENPAGE_STATIC_FIELD_TYPES = new Set(['text', 'tpl', 'html', 'markdown', 'mapping', 'image']);

// flux 按钮图标只认 lucide 命名（resolveLucideIconStrict），fa 图标被静默丢弃。
const FA_ICON_TO_LUCIDE: Record<string, string> = {
  plus: 'plus',
  'plus-circle': 'circle-plus',
  trash: 'trash',
  'trash-o': 'trash',
  edit: 'pencil',
  pencil: 'pencil',
  'pencil-square-o': 'pencil',
  search: 'search',
  refresh: 'refresh-cw',
  times: 'x',
  close: 'x',
  check: 'check',
  'check-circle-o': 'circle-check',
  eye: 'eye',
  save: 'save',
  download: 'download',
  upload: 'upload',
  'angle-down': 'chevron-down',
  'angle-up': 'chevron-up',
  'angle-left': 'chevron-left',
  'angle-right': 'chevron-right',
  'exclamation-circle': 'circle-alert',
  'question-circle-o': 'circle-help',
};

function mapFaIconToLucide(icon: string): string | undefined {
  if (!icon.includes('fa-')) return icon;
  const name = icon.match(/fa-([a-z0-9-]+)/)?.[1];
  return name ? FA_ICON_TO_LUCIDE[name] : undefined;
}

function stripHtmlTags(value: string): string {
  return value.replace(/<[^>]*>/g, '').trim();
}

// MappingRenderer 是内容渲染器，只读 props.value，不做 schema name→scope 绑定；表单里的
// mapping 会永远空白。转成等价的 ${} 三元链 text 节点，由表单作用域供值。flux formula 的
// 相等是严格比较（===），数字/布尔键要补数值形态的比较分支。
function mappingToFormulaText(node: Record<string, unknown>): Record<string, unknown> | null {
  const name = node.name;
  if (typeof name !== 'string' || !node.map || typeof node.map !== 'object') return null;
  const entries = Object.entries(node.map as Record<string, unknown>).filter(
    ([key]) => key !== '*',
  );
  if (entries.length === 0) return null;
  const quote = (value: string) => '"' + value.replace(/"/g, '\\"') + '"';
  const keyCondition = (key: string) => {
    const conditions = [`${name} === ${quote(key)}`];
    if (key === 'true') conditions.push(`${name} === true`);
    else if (key === 'false') conditions.push(`${name} === false`);
    else if (/^-?\d+(\.\d+)?$/.test(key)) conditions.push(`${name} === ${key}`);
    return conditions.join(' || ');
  };
  let expression: string | null = null;
  for (let i = entries.length - 1; i >= 0; i--) {
    const [key, rawValue] = entries[i];
    if (typeof rawValue !== 'string') continue;
    const hit = quote(stripHtmlTags(rawValue));
    const condition = keyCondition(key);
    expression = expression
      ? `(${condition}) ? ${hit} : ${expression}`
      : `${condition} ? ${hit} : ""`;
  }
  if (!expression) return null;
  return { type: 'text', text: '${' + expression + '}' };
}

registerPageTransformer({
  id: 'flux:genpage-static-fields',
  order: 40,
  transform: (schema) => {
    walkSchemaReplace(schema, (node, ancestors) => {
      // fa 图标 → lucide（未知 fa 名去掉图标，避免渲染退化）
      if (typeof node.icon === 'string' && node.icon.includes('fa-')) {
        const mapped = mapFaIconToLucide(node.icon);
        if (mapped) node.icon = mapped;
        else delete node.icon;
      }
      // mapping 的 map 值允许内嵌 HTML 片段（label label-success 等），flux 按纯文本渲染会吐出/吞掉标签
      if (node.type === 'mapping' && node.map && typeof node.map === 'object') {
        for (const [key, value] of Object.entries(node.map as Record<string, unknown>)) {
          if (typeof value === 'string' && value.includes('<')) {
            (node.map as Record<string, unknown>)[key] = stripHtmlTags(value);
          }
        }
      }
      // 展示型字段 + name + label = 旧版表单静态项 → 包成 label+value 复合节点。
      // 只在 form 上下文内转换，且必须排除表格列上下文：crud 列定义（type:text + name + label）
      // 形态相同，而 picker 的内嵌 CRUD（pickerSchema）恰好位于编辑 form 之内——
      // 仅凭 "有 form 祖先" 会把 picker 列误包成 container，摧毁整列（列名/取值全丢）。
      if (
        !ancestors.includes('form') ||
        ancestors.includes('crud') ||
        ancestors.includes('table') ||
        !GENPAGE_STATIC_FIELD_TYPES.has(String(node.type)) ||
        typeof node.name !== 'string' ||
        typeof node.label !== 'string'
      ) {
        return;
      }
      const valueNode: Record<string, unknown> = { ...node };
      delete valueNode.label;
      if (typeof valueNode.className === 'string') delete valueNode.className;
      const formula = mappingToFormulaText(valueNode);
      if (formula) {
        valueNode.type = formula.type;
        valueNode.text = formula.text;
        delete valueNode.map;
        delete valueNode.name;
      }
      const container: Record<string, unknown> = {
        type: 'container',
        className: ['flux-static-field', typeof node.className === 'string' ? node.className : '']
          .filter(Boolean)
          .join(' '),
        body: [{ type: 'text', text: node.label, className: 'flux-static-field-label' }, valueNode],
      };
      return container;
    });
    return schema;
  },
});

// input-tree / tree-select 的远程 source flux 不支持（InputTreeSchema 只有
// options / childrenSource），树会停在「未找到结果」。这里在页面加载时预取并内联为静态 options。
// source 支持字符串形（@query:X__findList/value:id,label:deptName,children?...）和
// 对象形（{url}）；选择器段 /value:<valueKey>,<labelKey>:<labelValue>,children 决定行映射键。
function parseSourceKeys(url: string): { labelKey: string; valueKey: string } {
  const selection = url.match(/\/value:([^?]+)/)?.[1] ?? '';
  let labelKey = 'label';
  let valueKey = 'value';
  for (const rawPair of selection.split(',')) {
    const pair = decodeURIComponent(rawPair).trim();
    const idx = pair.indexOf(':');
    if (idx <= 0) continue;
    const key = pair.slice(0, idx);
    const mapped = pair.slice(idx + 1);
    if (key === 'label') labelKey = mapped;
    else if (key === 'value') valueKey = mapped;
  }
  return { labelKey, valueKey };
}

function toTreeOptions(rows: unknown, labelKey: string, valueKey: string): unknown[] {
  if (!Array.isArray(rows)) return [];
  return rows
    .filter((row): row is Record<string, unknown> => !!row && typeof row === 'object')
    .map((row) => {
      const option: Record<string, unknown> = {
        label: row[labelKey] ?? row.label ?? row.name ?? '',
        value: row[valueKey] ?? row.value ?? row.id,
      };
      const children = row.children ?? row.items;
      if (Array.isArray(children) && children.length > 0) {
        option.children = toTreeOptions(children, labelKey, valueKey);
      }
      return option;
    });
}

registerPageTransformer({
  id: 'flux:genpage-tree-source',
  order: 45,
  transform: async (schema) => {
    const loads: Promise<void>[] = [];
    walkSchema(schema, (node) => {
      if (node.type !== 'input-tree' && node.type !== 'tree-select') return;
      const source = node.source;
      const url =
        typeof source === 'string'
          ? source
          : source &&
              typeof source === 'object' &&
              typeof (source as { url?: unknown }).url === 'string'
            ? (source as { url: string }).url
            : null;
      if (!url) return;
      delete node.source;
      const { labelKey, valueKey } = parseSourceKeys(url);
      loads.push(
        (async () => {
          // mock 模式优先取内存树数据，避免 dev:mock（无后端）下树永远空
          const mocked = await tryMockNopRpc(url);
          return mocked ?? (await nopRpcRequest<unknown>({ url }));
        })()
          .then((resp) => {
            if (resp.status !== 0) {
              throw new Error(resp.msg || `tree source failed: ${resp.status}`);
            }
            node.options = toTreeOptions(resp.data, labelKey, valueKey);
          })
          .catch((error: unknown) => {
            // 供数失败时树退化为空选项，不阻塞整页渲染
            node.options = [];
            console.warn('[flux:genpage-tree-source] failed to load', url, error);
          }),
      );
    });
    await Promise.all(loads);
    return schema;
  },
});

interface CreateMainFluxEnvOptions {
  navigate: (to: string | number, options?: { replace?: boolean }) => void;
}

type FluxNotifyLevel = 'info' | 'success' | 'warning' | 'error';

// 宿主提供 reportSchemaDiagnostics 后 flux 不再走它的默认 console reporter，这里保留同样的
// 按严重级别分流（error → console.error，其余 → console.warn），并同时写入 fluxDebug 结构化通道。
function reportSchemaDiagnostic(diagnostic: SchemaDiagnostic): void {
  recordFluxDiagnostic({
    code: diagnostic.code,
    severity: diagnostic.severity,
    source: diagnostic.source,
    path: diagnostic.path,
    message: diagnostic.message,
    url: diagnostic.sourceLocation?.file,
  });
  const location = diagnostic.sourceLocation?.file ? `${diagnostic.sourceLocation.file} ` : '';
  const message =
    `[flux] schema ${diagnostic.severity} ${diagnostic.code} ${location}${diagnostic.path} ${diagnostic.message}`.trim();
  if (diagnostic.severity === 'error') {
    console.error(message);
    return;
  }
  console.warn(message);
}

export function createMainFluxEnv({ navigate }: CreateMainFluxEnvOptions): FluxRendererEnv {
  return {
    reportSchemaDiagnostics: reportSchemaDiagnostic,
    // flux dispatch 的 per-fire AbortController 在 cancel-previous（deps 变化/新 dispatch）
    // 时会 abort ctx.signal。flux 自身通过 useCrudLoadAction 的 cancelled flag
    // （crud-renderer-state.ts 的 useEffect cleanup）已正确处理语义取消，fetcher 监听
    // signal 是冗余的带宽优化。但 mainHttpClient（client.ts:188）当前把无 reason 的
    // parent abort 误判为 timeout 并抛错，导致 crud loadAction 收到空结果。
    // 因此这里刻意不传 ctx.signal —— 让请求自然完成，由 flux cancelled flag 决定是否丢弃。
    fetcher: async <T = unknown>(
      api: FluxApiRequest,
      ctx: FluxApiRequestContext,
    ): Promise<ApiResponse<T>> => {
      recordFluxDebug({ phase: 'request', url: api.url, method: api.method, data: api.data });
      // 文件上传：scope 携带 __uploadFileRef 时，走 multipart 上传分支。
      const uploadFile = readUploadFile(ctx);
      if (uploadFile) {
        const uploaded = await uploadToNop<T>(api, uploadFile);
        recordFluxDebug({
          phase: 'response',
          url: api.url,
          status: uploaded.status,
          dataPreview: JSON.stringify(uploaded.data ?? null).slice(0, 300),
        });
        return uploaded;
      }
      // mock 模式（dev:mock，无 Java 后端）下命中 mock 端点直接供数，未命中走真实链路
      // （ExecutableApiRequest.params 恒为 never，data 即请求体）
      const mocked = await tryMockNopRpc(api.url, api.data);
      if (mocked) {
        recordFluxDebug({
          phase: 'response',
          url: api.url,
          status: mocked.status,
          dataPreview: JSON.stringify(mocked.data ?? null).slice(0, 300),
        });
        return mocked as ApiResponse<T>;
      }
      const resp = await nopRpcRequest<T>({
        url: api.url,
        method: api.method,
        params: api.params,
        data: api.data,
        headers: api.headers,
        selection: api.selection || undefined,
        explicitDataKeys: Array.isArray(api.explicitDataKeys)
          ? api.explicitDataKeys.filter((key): key is string => typeof key === 'string')
          : undefined,
        scopeData: ctx.scope.readVisible(),
        responseType: api.responseType,
        downloadFileName: api.downloadFileName,
      });
      recordFluxDebug({
        phase: 'response',
        url: api.url,
        status: resp.status,
        dataPreview: JSON.stringify(resp.data ?? null).slice(0, 300),
      });
      return resp;
    },
    monitor: {
      onError: (payload: { phase: string; error: unknown }) => {
        recordFluxDebug({
          phase: 'error',
          url: payload.phase,
          error:
            payload.error instanceof Error
              ? payload.error.message
              : String(payload.error?.toString?.() ?? payload.error),
        });
        console.warn(
          '[flux] error phase=' +
            payload.phase +
            ' err=' +
            (payload.error instanceof Error
              ? payload.error.message
              : String(payload.error?.toString?.() ?? payload.error)),
        );
      },
    },
    notify: (level: FluxNotifyLevel, message: string) => {
      recordFluxDebug({ phase: 'notify', level, message });
      if (level === 'success') {
        toast.success(message);
        return;
      }

      if (level === 'error') {
        toast.error(message);
        return;
      }

      if (level === 'warning') {
        toast.warning(message);
        return;
      }

      toast(message);
    },
    navigate,
    confirm: async (message: string, title?: string) =>
      confirmInApp(message, { title, className: 'flux-confirm-dialog' }),
    locale: normalizeLanguageCode(i18n.language),
    loadPage: (path: string, signal?: AbortSignal) =>
      withPageCache(normalizeLanguageCode(i18n.language), path, () =>
        fetchFluxPage(path, signal).then((schema) =>
          applyPageTransformers(schema, { schemaPath: path, pageType: 'flux' }),
        ),
      ),
    loadDict: (name: string, signal?: AbortSignal) =>
      // flux 的 DictBean.value 类型标 string，但真实 DictProvider 返回数字值且运行时按值匹配，
      // 这里透传数字/字符串混合形态，仅在类型上收口
      withDictCache(normalizeLanguageCode(i18n.language), name, () =>
        fetchFluxDict(name, signal),
      ) as Promise<DictBean>,
  };
}
