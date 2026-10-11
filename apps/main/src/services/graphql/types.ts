// nop 后端 GraphQL/RPC URL 约定（@query:/@mutation:/gql:selection 等）
// 所需的请求选项形状。字段集是 @query:/@mutation: 变换与 picker loadOptions
// 的输入契约，不可随意裁剪。
export interface GraphQLRequestOptions {
  method?: string;
  url: string;
  query?: Record<string, unknown>;
  data?: unknown;
  headers?: Record<string, string>;
  responseType?: 'json' | 'blob' | 'text';
  silent?: boolean;
  rawResponse?: boolean;
  useAlert?: boolean;
  responseKey?: string;
  withToken?: boolean;
  'gql:selection'?: string;
  useApiUrl?: boolean;
  delimiter?: string;
  valueField?: string;
  labelField?: string;
  filter?: Record<string, unknown>;
  cancelExecutor?: (cancel: () => void) => void;
}
