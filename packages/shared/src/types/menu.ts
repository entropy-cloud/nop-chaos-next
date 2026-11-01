/** 移动端底部 tab bar 条目（chromeless 壳按此渲染；来源 sitemap 资源 meta.tab） */
export interface MenuTabSpec {
  /** lucide 图标名，缺省回落到菜单 icon */
  icon?: string;
  /** 排序，升序 */
  order?: number;
  /** 文案，缺省回落到菜单 title */
  label?: string;
}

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
  tab?: MenuTabSpec;
}

export interface MenuResponse {
  items: MenuItem[];
  home?: string;
}
