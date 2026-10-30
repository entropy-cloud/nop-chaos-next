export interface MenuItem {
  id: string;
  /** 免登录页面（sitemap noAuth）：未登录也注册路由（注册/找回等认证流页面） */
  noAuth?: boolean;
  title?: string;
  titleKey?: string;
  path: string;
  icon?: string;
  children?: MenuItem[];
  badge?: string;
  pageType: 'builtin' | 'flux' | 'iframe' | 'external';
  componentId?: string;
  schemaPath?: string;
  frameSrc?: string;
  externalUrl?: string;
  roles?: string[];
  sort?: number;
  hideInMenu?: boolean;
}

export interface MenuResponse {
  items: MenuItem[];
  home?: string;
}
