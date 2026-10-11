import { useMemo } from 'react';
import { hasPlatformAdminRole } from '@nop-chaos/shared';

export function evaluatePermission(userRoles: string[], requiredRoles?: string[]): boolean {
  if (!requiredRoles || requiredRoles.length === 0) {
    return true;
  }

  // 镜像服务端 SiteMapProviderImpl.isSkipForAdmin：平台 admin 角色跳过角色判定
  // （业务角色「管理员」中文字面不触发；配置门控不对称性见 shared PLATFORM_ADMIN_ROLES 注记）。
  if (hasPlatformAdminRole(userRoles)) {
    return true;
  }

  const allowed = new Set(requiredRoles);
  return userRoles.some((role) => allowed.has(role));
}

export function usePermissionGuard(userRoles: string[], requiredRoles?: string[]): boolean {
  return useMemo(() => evaluatePermission(userRoles, requiredRoles), [requiredRoles, userRoles]);
}
