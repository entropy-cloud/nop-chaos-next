import { describe, expect, it } from 'vitest';
import { evaluatePermission } from './usePermissionGuard';

describe('usePermissionGuard logic', () => {
  it('returns true when no required roles', () => {
    expect(evaluatePermission(['admin'])).toBe(true);
    expect(evaluatePermission([])).toBe(true);
  });

  it('returns true when user has required role', () => {
    expect(evaluatePermission(['admin', 'user'], ['admin'])).toBe(true);
    expect(evaluatePermission(['user'], ['user'])).toBe(true);
  });

  it('returns false when user lacks required role', () => {
    expect(evaluatePermission(['user'], ['admin'])).toBe(false);
    expect(evaluatePermission([], ['admin'])).toBe(false);
  });

  it('returns true when required roles is empty array', () => {
    expect(evaluatePermission(['admin'], [])).toBe(true);
  });

  // 平台 admin 旁路（镜像服务端 SiteMapProviderImpl.isSkipForAdmin）：
  // roles 含 admin/nop-admin 的用户对任意 role-scoped 资源放行。
  describe('platform admin bypass', () => {
    it('allows platform admin on role-scoped resources', () => {
      expect(evaluatePermission(['admin', 'user'], ['采购员'])).toBe(true);
      expect(evaluatePermission(['nop-admin'], ['销售员', '库管员'])).toBe(true);
      expect(evaluatePermission(['admin'], ['管理员'])).toBe(true);
    });

    it('does not bypass for business role 管理员 (separate namespace)', () => {
      expect(evaluatePermission(['管理员'], ['采购员'])).toBe(false);
      expect(evaluatePermission(['管理员', 'user'], ['admin'])).toBe(false);
    });

    it('does not change literal intersection for non-admin users', () => {
      expect(evaluatePermission(['采购员'], ['采购员', '销售员'])).toBe(true);
      expect(evaluatePermission(['采购员'], ['财务员'])).toBe(false);
    });
  });
});
