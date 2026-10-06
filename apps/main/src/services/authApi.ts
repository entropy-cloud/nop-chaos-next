import { getAuthConfig } from '@nop-chaos/shared';
import type { AuthSession, AuthTokens, User } from '@nop-chaos/shared';
import { isMockEnabled } from '../config/env';
import { ajaxFetch, nopRpcRequest } from './http';
import {
  fetchMockCurrentUser,
  mockLoginWithPassword,
  mockLogoutRequest,
  mockRefreshAccessToken,
} from './mockApi/auth';

interface LoginApiResponse {
  accessToken?: string;
  expiresIn?: number;
  refreshToken?: string;
  refreshExpiresIn?: number;
  userInfo?: LegacyUserInfoResponse;
}

interface LegacyRoleInfo {
  value?: string;
  roleId?: string;
  roleName?: string;
}

interface LegacyUserInfoResponse {
  username?: string;
  userName?: string;
  realname?: string;
  nickName?: string;
  nickname?: string;
  avatar?: string;
  email?: string;
  roles?: LegacyRoleInfo[];
  // 服务端 LoginUserInfo 权威字段（无 getRoles getter，Jackson 永不输出 roles 形态）——
  // login 原生路径（loginWithPassword selection 未做子字段别名）直接携带 roleInfos。
  roleInfos?: LegacyRoleInfo[];
}

export interface RefreshAccessTokenResult {
  accessToken: string;
  expiresIn: number;
  refreshToken?: string;
  refreshExpiresIn?: number;
}

function normalizeUser(payload: LegacyUserInfoResponse): User {
  const username = payload.username ?? payload.userName ?? 'unknown';
  // WI-02（F-R20 断点②）：双路径收敛——fetchCurrentUser 查询别名（服务端 @selection 已翻成
  // {value} 形态）与 login 原生形态（roleInfos{roleId} 直入）。两形态合并后仍保留 Array.isArray
  // 守卫：双形态均缺失回退 []。{value} 形态为 mock/E2E-mock 承重，勿简化删除任一分支。
  const rawRoles = Array.isArray(payload.roles)
    ? payload.roles
    : Array.isArray(payload.roleInfos)
      ? payload.roleInfos
      : [];
  const roles = rawRoles
    .map((item) => item.value ?? item.roleId)
    .filter((value): value is string => Boolean(value));

  return {
    id: username,
    username,
    nickname: payload.nickname ?? payload.nickName ?? payload.realname,
    avatar: payload.avatar,
    email: payload.email,
    roles,
  };
}

function buildTokenHeaders(token?: string) {
  if (!token) {
    return undefined;
  }

  return {
    'x-access-token': token,
    authorization: `Bearer ${token}`,
  };
}

function buildTokens(payload: LoginApiResponse, token: string): AuthTokens {
  const now = Date.now();

  return {
    accessToken: token,
    refreshToken: payload.refreshToken,
    expiresAt: payload.expiresIn ? now + payload.expiresIn * 1000 : undefined,
    refreshExpiresAt: payload.refreshExpiresIn ? now + payload.refreshExpiresIn * 1000 : undefined,
  };
}

export async function fetchCurrentUser(token?: string): Promise<User> {
  if (isMockEnabled()) {
    return fetchMockCurrentUser(token);
  }

  const resp = await nopRpcRequest<LegacyUserInfoResponse>({
    url: '@query:LoginApi__getLoginUserInfo/username:userName,realname:nickName,roles:roleInfos{value:roleId,roleName}',
    data: { accessToken: token },
    headers: buildTokenHeaders(token),
  });
  if (resp.status !== 0) {
    throw new Error(resp.msg ?? '获取用户信息失败');
  }

  return normalizeUser(resp.data ?? {});
}

export async function loginWithPassword(username: string, password: string): Promise<AuthSession> {
  if (isMockEnabled()) {
    return mockLoginWithPassword(username, password);
  }

  const loginResponse = await ajaxFetch<LoginApiResponse>(
    '/r/LoginApi__login?@selection=accessToken,expiresIn,refreshToken,refreshExpiresIn,userInfo',
    {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
      },
      withAuth: false,
      data: {
        loginType: 1,
        principalId: username,
        principalSecret: password,
      },
    },
  );

  const token = loginResponse.accessToken;

  if (!token) {
    throw new Error('Login response does not contain a token');
  }

  const user = loginResponse.userInfo
    ? normalizeUser(loginResponse.userInfo)
    : await fetchCurrentUser(token);

  return {
    user,
    token,
    tokens: buildTokens(loginResponse, token),
  };
}

export async function refreshAccessToken(refreshToken: string): Promise<RefreshAccessTokenResult> {
  if (isMockEnabled()) {
    return mockRefreshAccessToken(refreshToken);
  }

  const config = getAuthConfig();
  const response = await ajaxFetch<LoginApiResponse>(config.refreshTokenEndpoint, {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
    },
    withAuth: false,
    data: {
      refreshToken,
    },
  });

  const token = response.accessToken;

  if (!token) {
    throw new Error('Refresh token response does not contain a token');
  }

  return {
    accessToken: token,
    expiresIn: response.expiresIn ?? 0,
    refreshToken: response.refreshToken,
    refreshExpiresIn: response.refreshExpiresIn,
  };
}

export async function logoutRequest(token?: string): Promise<void> {
  if (isMockEnabled()) {
    await mockLogoutRequest();
    return;
  }

  if (!token) {
    return;
  }

  const resp = await nopRpcRequest<unknown>({
    url: '@mutation:LoginApi__logout',
    data: { accessToken: token },
    headers: buildTokenHeaders(token),
  });
  if (resp.status !== 0) {
    throw new Error(resp.msg ?? '退出登录失败');
  }
}
