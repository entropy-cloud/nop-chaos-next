import type { AuthSession, User } from '@nop-chaos/shared';

import { createDemoSession } from './demoSession';

/**
 * Nop RPC login endpoint. `@selection` keeps the payload to the fields the
 * session needs; `loginType: 1` is the password login the host's own login
 * flow uses.
 */
const LOGIN_PATH =
  '/r/LoginApi__login?@selection=accessToken,expiresIn,refreshToken,refreshExpiresIn,userInfo';

interface LoginUserInfo {
  userId?: string;
  userName?: string;
  username?: string;
  nickName?: string;
  nickname?: string;
  realname?: string;
  avatar?: string;
  roleInfos?: Array<{ roleId?: string; value?: string }>;
  roles?: Array<{ roleId?: string; value?: string }>;
}

interface LoginApiData {
  accessToken?: string;
  expiresIn?: number;
  refreshToken?: string;
  refreshExpiresIn?: number;
  userInfo?: LoginUserInfo;
}

interface LoginApiResponse extends Partial<LoginApiData> {
  status?: number;
  msg?: string;
  code?: string;
  /** nop RPC envelope: `{ status, data }`; mock hosts may answer flat. */
  data?: LoginApiData;
}

function normalizeUser(info: LoginUserInfo | undefined, fallbackUsername: string): User {
  const username = info?.userName ?? info?.username ?? fallbackUsername;
  const rawRoles = Array.isArray(info?.roleInfos)
    ? info.roleInfos
    : Array.isArray(info?.roles)
      ? info.roles
      : [];
  const roles = rawRoles
    .map((role) => role.roleId ?? role.value)
    .filter((role): role is string => Boolean(role));

  return {
    id: info?.userId ?? username,
    username,
    nickname: info?.nickName ?? info?.nickname ?? info?.realname ?? username,
    avatar: info?.avatar ?? undefined,
    roles,
  };
}

/**
 * Log in against a real backend.
 *
 * Three outcomes, so the caller can distinguish "no backend" from a rejected
 * login:
 * - session — the backend accepted the credentials;
 * - `null` — no backend is serving the RPC endpoint. A mock/preview host is a
 *   static file server, so `/r/**` answers with an HTML page (or the request
 *   fails outright) instead of the RPC JSON envelope;
 * - throws — the backend answered but rejected the credentials.
 */
export async function loginWithBackend(
  username: string,
  password: string,
): Promise<AuthSession | null> {
  let response: Response;
  try {
    response = await fetch(LOGIN_PATH, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        loginType: 1,
        principalId: username,
        principalSecret: password,
      }),
    });
  } catch {
    return null;
  }

  if (!(response.headers.get('content-type') ?? '').includes('application/json')) {
    return null;
  }

  const body = (await response.json()) as LoginApiResponse;

  // A real backend answers the nop RPC envelope `{ status, data }`; mock hosts
  // may answer the login payload flat. Accept both.
  const payload: LoginApiData =
    body?.data && typeof body.data === 'object' ? body.data : (body as LoginApiData);
  const accessToken = payload?.accessToken;

  if (typeof body?.status === 'number' && body.status !== 0) {
    throw new Error(body.msg ?? body.code ?? `Login failed (status=${body.status})`);
  }
  if (!accessToken) {
    throw new Error(body?.msg ?? 'Login response does not contain an access token');
  }

  const { expiresIn, refreshToken, refreshExpiresIn, userInfo } = payload;

  return {
    user: normalizeUser(userInfo, username),
    token: accessToken,
    tokens: {
      accessToken,
      refreshToken,
      expiresAt: expiresIn ? Date.now() + expiresIn * 1000 : undefined,
      refreshExpiresAt: refreshExpiresIn ? Date.now() + refreshExpiresIn * 1000 : undefined,
    },
  };
}

/**
 * Resolve the session for a login attempt on both host flavors:
 * a real backend (the credentials are verified server-side) and a mock /
 * static host (no `/r/**` endpoint — any input yields the demo session, which
 * is the documented demo behavior).
 */
export async function resolveLoginSession(
  username: string,
  password: string,
): Promise<AuthSession> {
  const backendSession = await loginWithBackend(username, password);
  return backendSession ?? createDemoSession(username);
}
