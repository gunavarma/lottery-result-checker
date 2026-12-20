import type { APIRoute } from 'astro';
import {
  adminSessionCookie,
  getEffectiveAdminConfig,
  isSameOriginRequest,
  isSecureRequest,
  MIN_ADMIN_PASSWORD_LENGTH,
  readSessionFromRequest,
  requireAdminApi,
  resetAdminPasswordToEnv,
  rotateAdminPassword,
} from '@/lib/admin/session';
import { isProductionBuild } from '@/lib/runtime-env';

const NO_STORE_HEADERS = {
  'Content-Type': 'application/json; charset=utf-8',
  'Cache-Control': 'no-store',
  'Pragma': 'no-cache',
};

function jsonResponse(body: Record<string, unknown>, status = 200): Response {
  return new Response(JSON.stringify(body), {
    status,
    headers: NO_STORE_HEADERS,
  });
}

export const GET: APIRoute = async ({ request }) => {
  const denied = await requireAdminApi(request);
  if (denied) return denied;

  const config = await getEffectiveAdminConfig();
  return jsonResponse({
    success: true,
    username: config.username,
    source: config.customPasswordSet
      ? 'database'
      : config.configured
        ? 'environment'
        : config.devFallback
          ? 'dev-fallback'
          : 'unconfigured',
    envConfigured: config.configured,
    devFallback: config.devFallback && !config.customPasswordSet,
    customPasswordSet: config.customPasswordSet,
    rotatedAt: config.passwordRotatedAt ?? null,
    minLength: MIN_ADMIN_PASSWORD_LENGTH,
  });
};

export const POST: APIRoute = async ({ request, cookies }) => {
  const denied = await requireAdminApi(request);
  if (denied) return denied;

  if (!isSameOriginRequest(request)) {
    return jsonResponse(
      { success: false, error: 'Cross-origin password updates are rejected.' },
      403
    );
  }

  let body: Record<string, unknown>;
  try {
    body = (await request.json()) as Record<string, unknown>;
  } catch {
    return jsonResponse({ success: false, error: 'Invalid JSON request body.' }, 400);
  }

  const currentPassword = typeof body.currentPassword === 'string' ? body.currentPassword : '';
  const newPassword = typeof body.newPassword === 'string' ? body.newPassword : '';
  const confirmPassword =
    typeof body.confirmPassword === 'string' ? body.confirmPassword : '';
  const currentToken = readSessionFromRequest(request);

  const result = await rotateAdminPassword({
    currentPassword,
    newPassword,
    confirmPassword,
    currentToken,
  });

  if (!result.ok) {
    return jsonResponse({ success: false, error: result.error }, result.status);
  }

  if (currentToken) {
    const cookie = adminSessionCookie({
      secure: isProductionBuild() || isSecureRequest(request),
      now: result.sessionIssuedAtMs,
    });
    cookies.set(cookie.name, cookie.value, cookie.options);
  }

  return jsonResponse({
    success: true,
    rotatedAt: result.rotatedAt.toISOString(),
    message: 'Admin password updated. Earlier sessions have been invalidated.',
  });
};

export const DELETE: APIRoute = async ({ request, cookies }) => {
  const denied = await requireAdminApi(request);
  if (denied) return denied;

  if (!isSameOriginRequest(request)) {
    return jsonResponse(
      { success: false, error: 'Cross-origin password resets are rejected.' },
      403
    );
  }

  const currentToken = readSessionFromRequest(request);
  const result = await resetAdminPasswordToEnv(currentToken);

  if (!result.ok) {
    return jsonResponse({ success: false, error: result.error }, result.status);
  }

  if (currentToken) {
    const cookie = adminSessionCookie({
      secure: isProductionBuild() || isSecureRequest(request),
      now: result.sessionIssuedAtMs,
    });
    cookies.set(cookie.name, cookie.value, cookie.options);
  }

  return jsonResponse({
    success: true,
    rotatedAt: result.rotatedAt.toISOString(),
    message: 'Reverted to the deployment environment password. Earlier sessions have been invalidated.',
  });
};
