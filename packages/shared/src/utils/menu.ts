import type { MenuItem } from '../types/menu';

// 平台 admin 角色字面（镜像 nop-entropy NopAuthConstants.ROLE_ADMIN/ROLE_NOP_ADMIN，
// 服务端 SiteMapProviderImpl.isSkipForAdmin 对含这两个角色的用户跳过全部菜单/动作过滤）。
// 不对称性注记：服务端旁路受 nop.auth.skip-check-for-admin 门控（%dev/%test 显式 true，
// %prod 默认 false）；客户端镜像无条件——%prod 下服务端已预过滤站点地图，客户端不可能
// 「变出」未下发的路由，客户端守卫是 UX 镜像而非安全边界（数据/动作由服务端 enforcement 把守）。
// 业务角色「管理员」（中文字面）属另一命名空间，不得触发本旁路。
export const PLATFORM_ADMIN_ROLES: readonly string[] = ['admin', 'nop-admin'];

export function hasPlatformAdminRole(userRoles: string[]): boolean {
  return userRoles.some((role) => PLATFORM_ADMIN_ROLES.includes(role));
}

function pathToSegments(path: string): string[] {
  return path
    .replace(/(^\/+|\/+?$)/g, '')
    .split('/')
    .filter(Boolean);
}

export function matchMenuPath(routePath: string, currentPath: string): boolean {
  if (routePath === currentPath) {
    return true;
  }

  const routeSegments = pathToSegments(routePath);
  const currentSegments = pathToSegments(currentPath);

  if (routeSegments.length !== currentSegments.length) {
    return false;
  }

  return routeSegments.every(
    (segment, index) => segment.startsWith(':') || segment === currentSegments[index],
  );
}

export function flattenMenus(items: MenuItem[]): MenuItem[] {
  const result: MenuItem[] = [];

  for (const item of items) {
    result.push(item);
    if (item.children?.length) {
      result.push(...flattenMenus(item.children));
    }
  }

  return result;
}

export function findMenuItemByPath(items: MenuItem[], currentPath: string): MenuItem | undefined {
  for (const item of items) {
    if (matchMenuPath(item.path, currentPath)) {
      return item;
    }

    if (item.children?.length) {
      const nested = findMenuItemByPath(item.children, currentPath);
      if (nested) {
        return nested;
      }
    }
  }

  return undefined;
}

export function collectBreadcrumbTrail(
  items: MenuItem[],
  currentPath: string,
  trail: MenuItem[] = [],
): MenuItem[] {
  for (const item of items) {
    const nextTrail = [...trail, item];

    if (matchMenuPath(item.path, currentPath)) {
      return nextTrail;
    }

    if (item.children?.length) {
      const nested = collectBreadcrumbTrail(item.children, currentPath, nextTrail);
      if (nested.length > 0) {
        return nested;
      }
    }
  }

  return [];
}

export function filterMenusByRoles(items: MenuItem[], userRoles: string[]): MenuItem[] {
  const adminBypass = hasPlatformAdminRole(userRoles);
  return items.reduce<MenuItem[]>((result, item) => {
    const filteredChildren = item.children
      ? filterMenusByRoles(item.children, userRoles)
      : undefined;
    const hasVisibleChildren = Boolean(filteredChildren && filteredChildren.length > 0);

    if (!item.roles || item.roles.length === 0) {
      result.push({
        ...item,
        children: filteredChildren,
      });
      return result;
    }

    const allowed = new Set(item.roles);
    const selfAllowed = adminBypass || userRoles.some((role) => allowed.has(role));

    if (selfAllowed || hasVisibleChildren) {
      // When a parent has roles, passes selfAllowed, but all children were filtered out,
      // clear roles so it acts as a navigation container instead of a restricted page.
      // When a parent has no roles and all children are filtered, it is still kept as an
      // expandable empty container (consistent with the cleared-roles behavior above).
      const shouldClearRoles = selfAllowed && !hasVisibleChildren;
      result.push({
        ...item,
        children: filteredChildren,
        ...(shouldClearRoles ? { roles: undefined } : {}),
      });
    }

    return result;
  }, []);
}

export function sortMenus(items: MenuItem[]): MenuItem[] {
  return [...items]
    .sort((left: MenuItem, right: MenuItem) => (left.sort ?? 0) - (right.sort ?? 0))
    .map((item) => ({
      ...item,
      children: item.children ? sortMenus(item.children) : undefined,
    }));
}
