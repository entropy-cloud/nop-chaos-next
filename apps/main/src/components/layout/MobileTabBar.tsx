import { useMemo } from 'react';
import { renderIcon } from '@nop-chaos/core';
import { flattenMenus, sortMenus, type MenuItem } from '@nop-chaos/shared';
import { useLocation, useNavigate } from 'react-router-dom';
import { useMenuConfigQuery } from '../../hooks/useMenuConfig';

function normalizePath(path: string): string {
  const trimmed = path.replace(/\/+$/, '');
  return trimmed.startsWith('/') ? trimmed : `/${trimmed}`;
}

export interface MobileTabBarItem {
  id: string;
  path: string;
  label: string;
  icon?: string;
  order: number;
}

export function collectTabItems(items: MenuItem[]): MobileTabBarItem[] {
  return flattenMenus(sortMenus(items))
    .filter((item) => item.tab !== undefined)
    .map((item) => ({
      id: item.id,
      path: normalizePath(item.path),
      label: item.tab?.label ?? item.title ?? item.id,
      icon: item.tab?.icon ?? item.icon,
      order: item.tab?.order ?? item.sort ?? 0,
    }))
    .sort((a, b) => a.order - b.order);
}

/**
 * 移动端（chromeless 壳）底部 tab bar：由 sitemap 资源 meta.tab 声明的菜单项驱动，
 * 零条目时不渲染（不改变无 tab 配置站点的现状）。认证流路由（/auth/*）下隐藏。
 */
export function MobileTabBar() {
  const location = useLocation();
  const navigate = useNavigate();
  const menuQuery = useMenuConfigQuery();
  const items = useMemo(
    () => collectTabItems(menuQuery.data?.items ?? []),
    [menuQuery.data?.items],
  );

  if (items.length === 0 || location.pathname.startsWith('/auth/')) {
    return null;
  }

  const activePath = normalizePath(location.pathname);

  return (
    <nav className="nop-mobile-tabbar" aria-label="mobile-tabbar" data-nop-mobile-tabbar="true">
      {items.map((item) => {
        const active = activePath === item.path;
        return (
          <button
            key={item.id}
            type="button"
            className={active ? 'nop-mobile-tabbar-item is-active' : 'nop-mobile-tabbar-item'}
            aria-current={active ? 'page' : undefined}
            onClick={() => {
              if (!active) navigate(item.path);
            }}
          >
            <span className="nop-mobile-tabbar-icon">
              {renderIcon(item.icon, { className: 'size-6' })}
            </span>
            <span className="nop-mobile-tabbar-label">{item.label}</span>
          </button>
        );
      })}
    </nav>
  );
}
