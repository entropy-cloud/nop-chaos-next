import { isMockEnabled } from '../config/env';
import { fetchPageSchema } from '../services/pageApi';
import { nopRpcRequest } from '../services/http';
import { getMockFluxDict } from './mockData';
import type { FluxSchema } from '@nop-chaos/flux';

interface DictOption {
  label: string;
  // 真实 DictProvider 的字典值可能是数字/字符串（与实体列类型一致），这里按 unknown 透传
  value: unknown;
  code?: string;
  description?: string;
}

interface DictBean {
  name: string;
  label?: string;
  locale?: string;
  valueType?: string;
  options: DictOption[];
}

export async function fetchFluxPage(
  schemaPath: string,
  signal?: AbortSignal,
): Promise<FluxSchema> {
  const value = await fetchPageSchema(schemaPath, signal);

  if (!(value && typeof value === 'object' && 'type' in value)) {
    throw new Error(
      `Invalid Flux schema loaded from "${schemaPath}": expected an object with a "type" field`,
    );
  }

  return value as FluxSchema;
}

const MOCK_DICTS: Record<string, DictOption[]> = {
  role: [
    { label: '管理员', value: 'admin' },
    { label: '用户', value: 'user' },
    { label: '访客', value: 'guest' },
  ],
  status: [
    { label: '启用', value: 'active' },
    { label: '禁用', value: 'disabled' },
  ],
};

export async function fetchFluxDict(
  dictName: string,
  signal?: AbortSignal,
): Promise<DictBean> {
  if (isMockEnabled()) {
    const mock = MOCK_DICTS[dictName] ?? getMockFluxDict(dictName)?.options;
    if (mock) {
      return { name: dictName, options: mock };
    }
    // 未知字典名（真实页面的 auth/gender 等）穿透到真实链路：
    // 后端在线时由后端供数；e2e 用 route stub 供数。不能静默回空数组——
    // 那会让真实页面的所有字典下拉无声变空。
  }

  if (signal?.aborted) {
    throw signal.reason instanceof Error ? signal.reason : new Error('Dict fetch aborted');
  }

  // REST RPC 无需 @selection，DictProvider 返回完整 DictBean
  const response = await nopRpcRequest<DictBean>({
    url: '@query:DictProvider__getDict',
    data: { dictName },
    signal,
  });

  if (response.status !== 0) {
    throw new Error(response.msg || `Dict fetch failed: ${response.status}`);
  }

  return response.data ?? { name: dictName, options: [] };
}
