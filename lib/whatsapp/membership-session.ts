import crypto from 'node:crypto';
import { getServerEnv } from '@/lib/server-env';
import { isProductionBuild } from '@/lib/runtime-env';
import { readCookie } from '@/lib/admin/session';
import { timingSafeEqualStr } from '@/lib/security/auth';

export const MEMBERSHIP_SESSION_COOKIE = 'kd_membership_session';
const SESSION_TTL_SECONDS = 30 * 24 * 60 * 60;

function getSessionSecret(): string | null {
  const explicit = getServerEnv('MEMBERSHIP_SESSION_SECRET') || getServerEnv('WHATSAPP_DATA_ENCRYPTION_KEY');
  if (explicit) return explicit;
  if (!isProductionBuild()) {
    return 'keraladraws-dev-membership-session-secret';
  }
  return null;
}

function signPayload(payload: string, secret: string): string {
  return crypto.createHmac('sha256', secret).update(`kd-membership-v1:${payload}`).digest('base64url');
}

export function createMembershipSessionToken(membershipId: string, now: number = Date.now()): string | null {
  const secret = getSessionSecret();
  if (!secret || !membershipId) return null;
  const expiresAt = now + SESSION_TTL_SECONDS * 1000;
  const encodedId = Buffer.from(membershipId, 'utf8').toString('base64url');
  const payload = `${expiresAt}.${encodedId}`;
  return `${payload}.${signPayload(payload, secret)}`;
}

export function verifyMembershipSessionToken(token: string | null | undefined, now: number = Date.now()): string | null {
  if (!token) return null;
  const secret = getSessionSecret();
  if (!secret) return null;

  const parts = token.split('.');
  if (parts.length !== 3) return null;
  const [expiresRaw, encodedId, signature] = parts;
  if (!expiresRaw || !encodedId || !signature) return null;

  const expiresAt = Number(expiresRaw);
  if (!Number.isFinite(expiresAt) || expiresAt <= now) return null;

  const expectedSig = signPayload(`${expiresRaw}.${encodedId}`, secret);
  if (!timingSafeEqualStr(signature, expectedSig)) return null;

  try {
    const membershipId = Buffer.from(encodedId, 'base64url').toString('utf8');
    return membershipId || null;
  } catch {
    return null;
  }
}

export function readMembershipIdFromRequest(request: Request): string | null {
  const token = readCookie(request.headers.get('cookie'), MEMBERSHIP_SESSION_COOKIE);
  return verifyMembershipSessionToken(token);
}

export function buildMembershipSessionSetCookieHeader(membershipId: string, request: Request): string | null {
  const token = createMembershipSessionToken(membershipId);
  if (!token) return null;

  const isHttps = (() => {
    try {
      return new URL(request.url).protocol === 'https:';
    } catch {
      return false;
    }
  })();

  const parts = [
    `${MEMBERSHIP_SESSION_COOKIE}=${encodeURIComponent(token)}`,
    'Path=/',
    `Max-Age=${SESSION_TTL_SECONDS}`,
    'HttpOnly',
    'SameSite=Lax',
  ];
  if (isProductionBuild() || isHttps) {
    parts.push('Secure');
  }
  return parts.join('; ');
}

export function clearMembershipSessionSetCookieHeader(request: Request): string {
  const isHttps = (() => {
    try {
      return new URL(request.url).protocol === 'https:';
    } catch {
      return false;
    }
  })();

  const parts = [
    `${MEMBERSHIP_SESSION_COOKIE}=`,
    'Path=/',
    'Max-Age=0',
    'HttpOnly',
    'SameSite=Lax',
  ];
  if (isProductionBuild() || isHttps) {
    parts.push('Secure');
  }
  return parts.join('; ');
}
