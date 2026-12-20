import { describe, it, expect, beforeEach, afterEach, vi } from 'vitest';
import type { APIContext } from 'astro';
import { prisma } from '@/lib/prisma';
import {
  ADMIN_SESSION_COOKIE,
  clearAdminPasswordCache,
  createSessionToken,
  getEffectiveAdminConfig,
  hashAdminPassword,
  isAdminSessionAsync,
  MIN_ADMIN_PASSWORD_LENGTH,
  requireAdminApi,
  verifyAdminCredentialsAsync,
  verifyAdminPasswordHash,
} from '@/lib/admin/session';
import {
  DELETE as passwordDeleteHandler,
  GET as passwordGetHandler,
  POST as passwordPostHandler,
} from '@/astro/pages/api/admin/password';
import { POST as loginPostHandler } from '@/astro/pages/api/admin/login';

const ORIGINAL_ENV = { ...process.env };
const TEST_ENV_PASSWORD = 'super-strong-env-password-12345';
const TEST_NEW_PASSWORD = 'rotated-strong-admin-password-67890';
const TEST_SECRET = 'admin_secret_test_1234567890abcdef';

type MockCookieSetCall = {
  name: string;
  value: string;
  options?: Record<string, unknown>;
};

function callRouteWithCookies(
  handler: (context: APIContext) => Response | Promise<Response>,
  request: Request
): { responsePromise: Promise<Response>; cookieCalls: MockCookieSetCall[] } {
  const cookieCalls: MockCookieSetCall[] = [];
  const cookies = {
    set(name: string, value: string, options?: Record<string, unknown>) {
      cookieCalls.push({ name, value, options });
    },
    get() {
      return undefined;
    },
    has() {
      return false;
    },
    delete() {},
    headers() {
      return [];
    },
  };
  return {
    responsePromise: Promise.resolve(
      handler({ request, params: {}, cookies } as unknown as APIContext)
    ),
    cookieCalls,
  };
}

describe('Admin password rotation & persistence', () => {
  let storedCredential: {
    scope: string;
    hash: string;
    rotatedAt: Date;
  } | null = null;

  beforeEach(() => {
    process.env.ADMIN_USERNAME = 'admin';
    process.env.ADMIN_PASSWORD = TEST_ENV_PASSWORD;
    delete process.env.ADMIN_PASSWORD_SHA256;
    process.env.ADMIN_SECRET = TEST_SECRET;

    storedCredential = null;
    clearAdminPasswordCache();

    vi.spyOn(prisma.automationCredential, 'findUnique').mockImplementation((async (args: any) => {
      if (args?.where?.scope === 'admin_password' && storedCredential) {
        return { ...storedCredential };
      }
      return null;
    }) as any);

    vi.spyOn(prisma.automationCredential, 'upsert').mockImplementation((async (args: any) => {
      const scope = args?.where?.scope;
      if (scope === 'admin_password') {
        storedCredential = {
          scope,
          hash: args.update?.hash ?? args.create?.hash,
          rotatedAt: args.update?.rotatedAt ?? args.create?.rotatedAt ?? new Date(),
        };
        return { ...storedCredential };
      }
      throw new Error(`Unexpected upsert scope: ${String(scope)}`);
    }) as any);

    vi.spyOn(prisma.automationCredential, 'deleteMany').mockImplementation((async (args: any) => {
      if (args?.where?.scope === 'admin_password') {
        const count = storedCredential ? 1 : 0;
        storedCredential = null;
        return { count };
      }
      return { count: 0 };
    }) as any);
  });

  afterEach(() => {
    vi.restoreAllMocks();
    clearAdminPasswordCache();
    process.env = { ...ORIGINAL_ENV };
  });

  it('hashes and verifies PBKDF2 admin password records without plaintext leakage', () => {
    const hash = hashAdminPassword(TEST_NEW_PASSWORD);
    expect(hash.startsWith('pbkdf2$120000$')).toBe(true);
    expect(hash).not.toContain(TEST_NEW_PASSWORD);
    expect(verifyAdminPasswordHash(TEST_NEW_PASSWORD, hash)).toBe(true);
    expect(verifyAdminPasswordHash('wrong-password-123456', hash)).toBe(false);
    expect(verifyAdminPasswordHash(TEST_NEW_PASSWORD, 'malformed-hash')).toBe(false);
  });

  it('GET /api/admin/password rejects unauthenticated callers and reports credential source when authenticated', async () => {
    const unauthReq = new Request('https://www.keraladraws.com/api/admin/password', {
      method: 'GET',
    });
    const unauthRes = await callRouteWithCookies(passwordGetHandler, unauthReq).responsePromise;
    expect(unauthRes.status).toBe(401);

    const token = createSessionToken();
    const authReq = new Request('https://www.keraladraws.com/api/admin/password', {
      method: 'GET',
      headers: {
        Cookie: `${ADMIN_SESSION_COOKIE}=${encodeURIComponent(token)}`,
      },
    });
    const authRes = await callRouteWithCookies(passwordGetHandler, authReq).responsePromise;
    expect(authRes.status).toBe(200);

    const body = await authRes.json();
    expect(body).toMatchObject({
      success: true,
      username: 'admin',
      source: 'environment',
      envConfigured: true,
      customPasswordSet: false,
      minLength: MIN_ADMIN_PASSWORD_LENGTH,
    });
  });

  it('rejects cross-origin, invalid current password, short password, and mismatched confirmation updates', async () => {
    const token = createSessionToken();

    // Cross-origin rejection
    const csrfReq = new Request('https://www.keraladraws.com/api/admin/password', {
      method: 'POST',
      headers: {
        Origin: 'https://evil.example',
        'Content-Type': 'application/json',
        Cookie: `${ADMIN_SESSION_COOKIE}=${encodeURIComponent(token)}`,
      },
      body: JSON.stringify({
        currentPassword: TEST_ENV_PASSWORD,
        newPassword: TEST_NEW_PASSWORD,
        confirmPassword: TEST_NEW_PASSWORD,
      }),
    });
    const csrfRes = await callRouteWithCookies(passwordPostHandler, csrfReq).responsePromise;
    expect(csrfRes.status).toBe(403);

    // Wrong current password
    const wrongCurrentReq = new Request('https://www.keraladraws.com/api/admin/password', {
      method: 'POST',
      headers: {
        Origin: 'https://www.keraladraws.com',
        'Content-Type': 'application/json',
        Cookie: `${ADMIN_SESSION_COOKIE}=${encodeURIComponent(token)}`,
      },
      body: JSON.stringify({
        currentPassword: 'wrong-current-password-1234',
        newPassword: TEST_NEW_PASSWORD,
        confirmPassword: TEST_NEW_PASSWORD,
      }),
    });
    const wrongCurrentRes = await callRouteWithCookies(passwordPostHandler, wrongCurrentReq)
      .responsePromise;
    expect(wrongCurrentRes.status).toBe(403);

    // Too short new password
    const shortReq = new Request('https://www.keraladraws.com/api/admin/password', {
      method: 'POST',
      headers: {
        Origin: 'https://www.keraladraws.com',
        'Content-Type': 'application/json',
        Cookie: `${ADMIN_SESSION_COOKIE}=${encodeURIComponent(token)}`,
      },
      body: JSON.stringify({
        currentPassword: TEST_ENV_PASSWORD,
        newPassword: 'short',
        confirmPassword: 'short',
      }),
    });
    const shortRes = await callRouteWithCookies(passwordPostHandler, shortReq).responsePromise;
    expect(shortRes.status).toBe(400);

    // Mismatch confirmation
    const mismatchReq = new Request('https://www.keraladraws.com/api/admin/password', {
      method: 'POST',
      headers: {
        Origin: 'https://www.keraladraws.com',
        'Content-Type': 'application/json',
        Cookie: `${ADMIN_SESSION_COOKIE}=${encodeURIComponent(token)}`,
      },
      body: JSON.stringify({
        currentPassword: TEST_ENV_PASSWORD,
        newPassword: TEST_NEW_PASSWORD,
        confirmPassword: 'different-password-123456',
      }),
    });
    const mismatchRes = await callRouteWithCookies(passwordPostHandler, mismatchReq)
      .responsePromise;
    expect(mismatchRes.status).toBe(400);
    expect(storedCredential).toBeNull();
  });

  it('rotates password in database, invalidates older session tokens, refreshes caller cookie, and switches login verification', async () => {
    const oldIssuedAt = Date.now() - 10_000;
    const oldToken = createSessionToken(oldIssuedAt);

    const req = new Request('https://www.keraladraws.com/api/admin/password', {
      method: 'POST',
      headers: {
        Origin: 'https://www.keraladraws.com',
        'Content-Type': 'application/json',
        Cookie: `${ADMIN_SESSION_COOKIE}=${encodeURIComponent(oldToken)}`,
      },
      body: JSON.stringify({
        currentPassword: TEST_ENV_PASSWORD,
        newPassword: TEST_NEW_PASSWORD,
        confirmPassword: TEST_NEW_PASSWORD,
      }),
    });

    const { responsePromise, cookieCalls } = callRouteWithCookies(passwordPostHandler, req);
    const res = await responsePromise;
    expect(res.status).toBe(200);
    const body = await res.json();
    expect(body.success).toBe(true);

    // Stored hash is salted PBKDF2, not plaintext
    expect(storedCredential).not.toBeNull();
    expect(storedCredential?.hash.startsWith('pbkdf2$120000$')).toBe(true);
    expect(storedCredential?.hash).not.toContain(TEST_NEW_PASSWORD);

    // Effective config reports database override
    const config = await getEffectiveAdminConfig();
    expect(config.customPasswordSet).toBe(true);
    expect(config.loginAvailable).toBe(true);

    // Old password fails; new password succeeds
    expect(await verifyAdminCredentialsAsync('admin', TEST_ENV_PASSWORD)).toBe(false);
    expect(await verifyAdminCredentialsAsync('admin', TEST_NEW_PASSWORD)).toBe(true);

    // Login endpoint accepts new password and rejects old password (303 redirects)
    const badLoginReq = new Request('https://www.keraladraws.com/api/admin/login', {
      method: 'POST',
      headers: {
        Origin: 'https://www.keraladraws.com',
        'Content-Type': 'application/json',
      },
      body: JSON.stringify({ username: 'admin', password: TEST_ENV_PASSWORD }),
    });
    const { responsePromise: badLoginPromise, cookieCalls: badLoginCookies } =
      callRouteWithCookies(loginPostHandler, badLoginReq);
    const badLoginRes = await badLoginPromise;
    expect(badLoginRes.status).toBe(303);
    expect(badLoginRes.headers.get('location')).toContain('/admin/login?error=invalid');
    expect(badLoginCookies).toHaveLength(0);

    const goodLoginReq = new Request('https://www.keraladraws.com/api/admin/login', {
      method: 'POST',
      headers: {
        Origin: 'https://www.keraladraws.com',
        'Content-Type': 'application/json',
      },
      body: JSON.stringify({ username: 'admin', password: TEST_NEW_PASSWORD }),
    });
    const { responsePromise: goodLoginResPromise, cookieCalls: loginCookies } =
      callRouteWithCookies(loginPostHandler, goodLoginReq);
    const goodLoginRes = await goodLoginResPromise;
    expect(goodLoginRes.status).toBe(303);
    expect(goodLoginRes.headers.get('location')).toBe('/admin');
    expect(loginCookies.some((c) => c.name === ADMIN_SESSION_COOKIE)).toBe(true);

    // Earlier session token is invalidated; refreshed cookie stays valid
    const oldSessionReq = new Request('https://www.keraladraws.com/api/admin/password', {
      method: 'GET',
      headers: {
        Cookie: `${ADMIN_SESSION_COOKIE}=${encodeURIComponent(oldToken)}`,
      },
    });
    expect(await isAdminSessionAsync(oldSessionReq)).toBe(false);
    expect((await requireAdminApi(oldSessionReq))?.status).toBe(401);

    const refreshedCookie = cookieCalls.find((c) => c.name === ADMIN_SESSION_COOKIE);
    expect(refreshedCookie).toBeDefined();
    const refreshedReq = new Request('https://www.keraladraws.com/api/admin/password', {
      method: 'GET',
      headers: {
        Cookie: `${ADMIN_SESSION_COOKIE}=${encodeURIComponent(refreshedCookie!.value)}`,
      },
    });
    expect(await isAdminSessionAsync(refreshedReq)).toBe(true);
    expect(await requireAdminApi(refreshedReq)).toBeNull();

    const afterGetRes = await callRouteWithCookies(passwordGetHandler, refreshedReq)
      .responsePromise;
    expect(afterGetRes.status).toBe(200);
    const afterGetBody = await afterGetRes.json();
    expect(afterGetBody).toMatchObject({
      success: true,
      source: 'database',
      customPasswordSet: true,
    });
    expect(typeof afterGetBody.rotatedAt).toBe('string');
  });

  it('DELETE /api/admin/password reverts back to environment credentials and rotates session validity', async () => {
    const initialToken = createSessionToken(Date.now() - 10_000);

    const rotateReq = new Request('https://www.keraladraws.com/api/admin/password', {
      method: 'POST',
      headers: {
        Origin: 'https://www.keraladraws.com',
        'Content-Type': 'application/json',
        Cookie: `${ADMIN_SESSION_COOKIE}=${encodeURIComponent(initialToken)}`,
      },
      body: JSON.stringify({
        currentPassword: TEST_ENV_PASSWORD,
        newPassword: TEST_NEW_PASSWORD,
        confirmPassword: TEST_NEW_PASSWORD,
      }),
    });
    const { responsePromise: rotateResPromise, cookieCalls: rotateCookies } =
      callRouteWithCookies(passwordPostHandler, rotateReq);
    const rotateRes = await rotateResPromise;
    expect(rotateRes.status).toBe(200);
    const activeToken = rotateCookies[0]!.value;

    const resetReq = new Request('https://www.keraladraws.com/api/admin/password', {
      method: 'DELETE',
      headers: {
        Origin: 'https://www.keraladraws.com',
        Cookie: `${ADMIN_SESSION_COOKIE}=${encodeURIComponent(activeToken)}`,
      },
    });
    const { responsePromise: resetResPromise, cookieCalls: resetCookies } = callRouteWithCookies(
      passwordDeleteHandler,
      resetReq
    );
    const resetRes = await resetResPromise;
    expect(resetRes.status).toBe(200);
    expect(storedCredential).toBeNull();
    expect(resetCookies.some((c) => c.name === ADMIN_SESSION_COOKIE)).toBe(true);

    expect(await verifyAdminCredentialsAsync('admin', TEST_ENV_PASSWORD)).toBe(true);
    expect(await verifyAdminCredentialsAsync('admin', TEST_NEW_PASSWORD)).toBe(false);
  });
});
