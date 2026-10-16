import { afterEach, describe, expect, it, vi } from 'vitest';

import { loginWithBackend, resolveLoginSession } from './loginSession';

function jsonResponse(body: unknown, init: { status?: number } = {}) {
  return new Response(JSON.stringify(body), {
    status: init.status ?? 200,
    headers: { 'Content-Type': 'application/json' },
  });
}

function htmlResponse() {
  return new Response('<!doctype html><title>404</title>', {
    status: 404,
    headers: { 'Content-Type': 'text/html; charset=utf-8' },
  });
}

afterEach(() => {
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
});

describe('loginWithBackend', () => {
  it('returns a session from the backend login envelope', async () => {
    vi.stubGlobal(
      'fetch',
      vi.fn(async () =>
        jsonResponse({
          status: 0,
          data: {
            accessToken: 'real-token',
            expiresIn: 1800,
            refreshToken: 'real-refresh',
            userInfo: {
              userId: 'u-1',
              userName: 'nop',
              nickName: 'Nopper',
              roleInfos: [{ roleId: 'admin' }],
            },
          },
        }),
      ),
    );

    const session = await loginWithBackend('nop', '123');

    expect(session).not.toBeNull();
    expect(session!.token).toBe('real-token');
    expect(session!.tokens).toMatchObject({
      accessToken: 'real-token',
      refreshToken: 'real-refresh',
    });
    expect(session!.tokens!.expiresAt).toBeGreaterThan(Date.now());
    expect(session!.user).toMatchObject({
      id: 'u-1',
      username: 'nop',
      nickname: 'Nopper',
      roles: ['admin'],
    });
  });

  it('returns null when the host has no backend RPC (mock/static host)', async () => {
    vi.stubGlobal(
      'fetch',
      vi.fn(async () => htmlResponse()),
    );

    expect(await loginWithBackend('harbor', '123')).toBeNull();
  });

  it('accepts a flat login payload (mock host answers without the RPC envelope)', async () => {
    vi.stubGlobal(
      'fetch',
      vi.fn(async () =>
        jsonResponse({
          accessToken: 'mock-token:harbor',
          expiresIn: 300,
          refreshToken: 'mock-refresh-token:harbor',
          userInfo: {
            username: 'harbor',
            nickname: 'Harbor Mock User',
            roles: [{ value: 'admin' }],
          },
        }),
      ),
    );

    const session = await loginWithBackend('harbor', '123');

    expect(session).not.toBeNull();
    expect(session!.token).toBe('mock-token:harbor');
    expect(session!.tokens?.refreshToken).toBe('mock-refresh-token:harbor');
    expect(session!.user).toMatchObject({ username: 'harbor', roles: ['admin'] });
  });

  it('returns null when the request itself fails', async () => {
    vi.stubGlobal(
      'fetch',
      vi.fn(async () => {
        throw new Error('network down');
      }),
    );

    expect(await loginWithBackend('harbor', '123')).toBeNull();
  });

  it('throws when the backend rejects the credentials', async () => {
    vi.stubGlobal(
      'fetch',
      vi.fn(async () =>
        jsonResponse({ status: -1, code: 'nop.err.auth.login-check-fail', msg: 'bad credentials' }),
      ),
    );

    await expect(loginWithBackend('nop', 'wrong')).rejects.toThrow('bad credentials');
  });
});

describe('resolveLoginSession', () => {
  it('uses the backend session when a real backend answers', async () => {
    vi.stubGlobal(
      'fetch',
      vi.fn(async () => jsonResponse({ status: 0, data: { accessToken: 'real-token' } })),
    );

    const session = await resolveLoginSession('nop', '123');

    expect(session.token).toBe('real-token');
  });

  it('falls back to the demo session on a mock host', async () => {
    vi.stubGlobal(
      'fetch',
      vi.fn(async () => htmlResponse()),
    );

    const session = await resolveLoginSession('harbor', 'whatever');

    expect(session.token?.startsWith('extension-demo:harbor:')).toBe(true);
    expect(session.user).toMatchObject({ username: 'harbor' });
  });

  it('does not fall back to the demo session when the backend rejects credentials', async () => {
    vi.stubGlobal(
      'fetch',
      vi.fn(async () => jsonResponse({ status: -1, msg: 'bad credentials' })),
    );

    await expect(resolveLoginSession('nop', 'wrong')).rejects.toThrow('bad credentials');
  });
});
