import type { GraphQLRequestOptions } from './graphql/graphql';
import type { ApiResponse } from '@nop-chaos/flux';
import {
  createHttpClient,
  getAccessToken,
  getRefreshToken as getManagedRefreshToken,
  getValidToken,
  isApiPayload,
  setRefreshTokenFetcher,
  unwrapApiPayload,
} from '@nop-chaos/shared';
import { resolveNopRpcUrl } from './nopRpcResolver';
import { normalizeBlobData } from './httpBlob';
import i18n from '../config/i18n';
import { normalizeLanguageCode } from '../config/i18n/languages';
import { refreshAccessToken as requestRefreshAccessToken } from './authApi';
import { useAuthStore } from '../store/authStore';

interface AjaxRequestOptions {
  method?: string;
  headers?: Record<string, string>;
  withAuth?: boolean;
  data?: unknown;
  query?: Record<string, unknown>;
  responseType?: 'json' | 'blob' | 'text';
  signal?: AbortSignal;
  silent?: boolean;
}

function getApiBaseUrl() {
  if (import.meta.env.VITE_USE_API_PROXY === 'true') {
    return '';
  }

  return import.meta.env.VITE_API_BASE_URL?.replace(/\/$/, '') ?? '';
}

function getLocaleHeader() {
  return normalizeLanguageCode(i18n.language);
}

function syncStoreTokens(
  accessToken: string,
  refreshToken?: string,
  expiresIn?: number,
  refreshExpiresIn?: number,
) {
  useAuthStore.getState().setTokens(accessToken, refreshToken, expiresIn, refreshExpiresIn);
}

async function refreshWithStore(refreshToken: string) {
  const refreshed = await requestRefreshAccessToken(refreshToken);
  syncStoreTokens(
    refreshed.accessToken,
    refreshed.refreshToken ?? refreshToken,
    refreshed.expiresIn,
    refreshed.refreshExpiresIn,
  );
  return refreshed;
}

setRefreshTokenFetcher(refreshWithStore);

export const mainHttpClient = createHttpClient({
  getBaseUrl: getApiBaseUrl,
  getLocale: getLocaleHeader,
  getTimeoutMs: () => 15_000,
  getAuthToken: () => getAccessToken(),
  getRefreshToken: () => getManagedRefreshToken(),
  getValidToken,
  refreshAccessToken: async () => {
    const refreshToken = getManagedRefreshToken();

    if (!refreshToken) {
      throw new Error('No refresh token available');
    }

    const refreshed = await refreshWithStore(refreshToken);
    return refreshed.accessToken;
  },
  setAuthToken: (token) => {
    if (token) {
      useAuthStore.getState().setToken(token);
    }
  },
  clearTokens: () => {
    useAuthStore.getState().clearTokens();
  },
  onUnauthorized: () => {
    useAuthStore.getState().logout();
  },
});

async function getGraphQLTransforms() {
  return import('./graphql/graphql');
}

async function buildRequestOptions(
  path: string,
  options: AjaxRequestOptions,
): Promise<{ request: AjaxRequestOptions & { url: string }; operationName?: string }> {
  const { data, headers, query, ...requestOptions } = options;
  const { transformGraphQLRequest } = await getGraphQLTransforms();
  const graphQLRequest: GraphQLRequestOptions = {
    method: requestOptions.method,
    url: path,
    headers,
    data,
    query,
  };
  const transformed = transformGraphQLRequest(graphQLRequest);
  const request = transformed?.request ?? graphQLRequest;

  return {
    operationName: transformed?.operationName,
    request: {
      ...requestOptions,
      url: request.url,
      method: request.method ?? requestOptions.method ?? 'GET',
      headers: request.headers,
      query: request.query,
      data: request.data,
    },
  };
}

export async function ajaxFetch<T>(path: string, options: AjaxRequestOptions = {}): Promise<T> {
  const { normalizeGraphQLResponse } = await getGraphQLTransforms();
  const request = await buildRequestOptions(path, options);
  const response = await mainHttpClient.request(request.request);
  const normalizedData = request.operationName
    ? normalizeGraphQLResponse(response.data, request.operationName)
    : response.data;

  if (response.status < 200 || response.status >= 300) {
    const message =
      typeof normalizedData === 'object' &&
      normalizedData !== null &&
      'message' in normalizedData &&
      typeof normalizedData.message === 'string'
        ? normalizedData.message
        : typeof normalizedData === 'string' && normalizedData
          ? normalizedData
          : `Request failed: ${response.status}`;

    const error = new Error(message) as Error & { status?: number };
    error.status = response.status;
    throw error;
  }

  return unwrapApiPayload<T>(normalizedData);
}

export async function ajaxQuery<T>(
  path: string,
  data?: Record<string, unknown>,
  options: Omit<AjaxRequestOptions, 'data'> = {},
): Promise<T> {
  return ajaxFetch<T>(path, {
    ...options,
    method: options.method ?? 'POST',
    data,
  });
}

interface NopRpcRequestOptions {
  url: string;
  method?: string;
  params?: Record<string, unknown>;
  data?: unknown;
  headers?: Record<string, string>;
  signal?: AbortSignal;
  selection?: string;
  explicitDataKeys?: string[];
  scopeData?: unknown;
  responseType?: 'json' | 'blob' | 'text';
  downloadFileName?: string;
}

// 直接复用 flux 契约类型 ApiResponse<T>，删除冗余的 NopRpcResponse<T>。
// ApiResponse.data 是 `T | null`（错误路径 / 缺 envelope data 字段时为 null），
// 调用方在 `status !== 0` 时不应读 .data。`ok` 字段已废弃，success 由 `status === 0` 判定。
type NopRpcResponse<T> = ApiResponse<T>;

/**
 * flux 模式的 RPC 请求：识别 nop 的 @query:/@mutation:/@rpc: 等 url，
 * 统一转换为 /r/{Entity__method} RPC 调用（不走 graphql）。
 * 返回后端 raw envelope {status, code, msg, data}（status 是 RPC 状态码 0/-1，
 * 不是 HTTP status）；flux runtime 会按 status===0 计算 ok，业务控件用 response.data。
 */
export async function nopRpcRequest<T>(options: NopRpcRequestOptions): Promise<NopRpcResponse<T>> {
  // 合并 params 到 data（@query:/@mutation: URL 的各参数会走 buildRpcParams 变换）
  // flux 运行时在 api.params 中设置了 __autoPagination等参数，URL 中已有对应 query string，
  // 但显式传入 params 时优先使用，确保数据完整性。
  let mergedData = options.data;
  if (options.params && typeof options.params === 'object' && !Array.isArray(options.params)) {
    // flux autoPagination 会在 params 里放 page/pageSize 占位（值可能是 undefined），
    // undefined/null 值不得覆盖 data 里的实参（JSON 序列化后变成空 body → field-null-arg）
    const effectiveParams = Object.fromEntries(
      Object.entries(options.params).filter(([, v]) => v !== undefined && v !== null),
    );
    mergedData =
      typeof mergedData === 'object' && mergedData !== null && !Array.isArray(mergedData)
        ? { ...(mergedData as Record<string, unknown>), ...effectiveParams }
        : { ...effectiveParams };
  }

  const resolution = resolveNopRpcUrl(
    options.url,
    mergedData,
    options.selection,
    options.explicitDataKeys,
    options.scopeData,
  );
  if (resolution) {
    // @query: / @mutation: URL 由 resolveNopRpcUrl 处理
    try {
      const response = await mainHttpClient.request<T>({
        url: resolution.url,
        // 解析为 RPC 时以 resolver 的决定为准：@query:/@mutation:/r/ 一律 POST。
        // 若允许页面上的 method:get 覆盖它，请求体会被丢弃（GET 不带 body），
        // 后端收到空参数（实测 ReportDemo__renderHtml 报 field-null-arg）。
        method: resolution.method ?? options.method ?? 'POST',
        data: resolution.data,
        headers: options.headers,
        signal: options.signal,
        responseType: options.responseType,
      });
      if (response.status < 200 || response.status >= 300) {
        if (isApiPayload(response.data)) {
          const errorEnvelope = response.data as {
            status?: number;
            code?: string;
            msg?: string;
            data?: unknown;
            errors?: Record<string, string>;
          };
          const errorStatus = Number(errorEnvelope.status ?? -1);
          return {
            status: errorStatus,
            code: errorEnvelope.code,
            msg: errorEnvelope.msg,
            data: (errorEnvelope.data as T | undefined) ?? null,
            errors: errorEnvelope.errors,
            headers: response.headers,
            raw: response,
          };
        }
        const msg =
          typeof response.data === 'object' && response.data !== null
            ? (((response.data as Record<string, unknown>).msg as string) ??
              `Request failed: ${response.status}`)
            : `Request failed: ${response.status}`;
        const error = new Error(msg) as Error & { status?: number };
        error.status = response.status;
        throw error;
      }

      let body = response.data as unknown;
      if (options.responseType === 'blob' && body instanceof Blob) {
        const blobResult = await normalizeBlobData(body, {
          downloadFileName: options.downloadFileName,
          headers: response.headers,
        });
        if (blobResult instanceof Blob) {
          return {
            status: 0,
            data: blobResult as T,
            headers: response.headers,
            raw: response,
          };
        }
        body = blobResult;
      }

      const envelope = body as {
        status?: number;
        code?: string;
        msg?: string;
        data?: unknown;
        errors?: Record<string, string>;
      };
      const rpcStatus = envelope.status ?? -1;
      return {
        status: rpcStatus,
        code: envelope?.code,
        msg: envelope?.msg,
        data: (envelope?.data as T | undefined) ?? null,
        errors: envelope?.errors,
        headers: response.headers,
        raw: response,
      };
    } catch (err) {
      const error = err instanceof Error ? err : new Error(String(err));
      return { status: -1, data: null, headers: {}, raw: error };
    }
  }

  // 非 @query:/@mutation:/r/ URL，直接透传
  const url = options.url;
  const method = options.method ?? 'GET';
  try {
    const response = await mainHttpClient.request<T>({
      url,
      method,
      data: options.data,
      headers: options.headers,
      signal: options.signal,
      responseType: options.responseType,
    });
    // blob 透传（/p/ 二进制端点 → flux download 动作 Form 1 契约要求
    // {status:0, data:Blob, headers}——由 flux 动作按 content-disposition 命名保存，
    // 此处不得消费 blob（normalizeBlobData 的自动下载语义仅属 @query:/@mutation: 分支）。
    // 2xx 门禁前置 + JSON-in-blob 错误恢复：错误 envelope 不得作为成功 Blob 返回（假下载吞错）。
    if (options.responseType === 'blob' && response.data instanceof Blob) {
      const is2xx = response.status >= 200 && response.status < 300;
      const contentType = response.data.type || '';
      if (!is2xx || contentType.includes('json')) {
        let parsed: unknown;
        try {
          parsed = JSON.parse(await response.data.text());
        } catch {
          parsed = undefined;
        }
        const envelope = parsed as
          | { status?: number; code?: string; msg?: string; errors?: Record<string, string> }
          | undefined;
        if (envelope && typeof envelope === 'object' && typeof envelope.status === 'number') {
          return {
            status: envelope.status,
            code: envelope.code,
            msg: envelope.msg,
            data: null,
            errors: envelope.errors,
            headers: response.headers,
            raw: response,
          };
        }
        if (!is2xx) {
          const error = new Error(`Request failed: ${response.status}`) as Error & {
            status?: number;
          };
          error.status = response.status;
          throw error;
        }
        // 2xx 的非 envelope JSON（合法 JSON 文件下载）落到下方原样返回
      }
      return { status: 0, data: response.data as T, headers: response.headers, raw: response };
    }
    const body = response.data as unknown as {
      status?: number;
      code?: string;
      msg?: string;
      data?: unknown;
      errors?: Record<string, string>;
    };
    const hasEnvelope = body && typeof body === 'object' && 'status' in body;
    const rpcStatus = hasEnvelope ? (body.status ?? -1) : response.status;
    const rpcData = (hasEnvelope ? body.data : body) as T | null;
    return {
      status: rpcStatus,
      code: body?.code,
      msg: body?.msg,
      data: rpcData,
      errors: body?.errors,
      headers: response.headers,
      raw: response,
    };
  } catch (err) {
    const error = err instanceof Error ? err : new Error(String(err));
    return { status: -1, data: null, headers: {}, raw: error };
  }
}
