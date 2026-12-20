import { describe, it, expect, beforeEach, afterEach, vi } from 'vitest';
import { prisma } from '@/lib/prisma';
import { ADMIN_SESSION_COOKIE, createSessionToken } from '@/lib/admin/session';
import { decryptWhatsAppPhone, hashWhatsAppPhone } from '@/lib/whatsapp/phone-privacy';
import { maskWhatsAppPhone } from '@/lib/whatsapp/membership';
import {
  GET as subscribersGetHandler,
  POST as subscribersPostHandler,
} from '@/astro/pages/api/admin/whatsapp-subscribers';
import { GET as subscriberDetailGetHandler } from '@/astro/pages/api/admin/whatsapp-subscribers/[id]';
import { callRoute } from './helpers/astro-route';

const TEST_DATA_KEY = Buffer.alloc(32, 7).toString('base64');
const TEST_ADMIN_SECRET = 'admin_secret_manual_test_1234567890';
const TEST_ADMIN_PASSWORD = 'super-strong-admin-password-1234';
const ORIGINAL_ENV = { ...process.env };

function makeCookieHeaders(token: string, origin = 'https://www.keraladraws.com') {
  return {
    Origin: origin,
    'Content-Type': 'application/json',
    Cookie: `${ADMIN_SESSION_COOKIE}=${encodeURIComponent(token)}`,
  };
}

describe('Manual WhatsApp subscriber creation & directory integration', () => {
  const memberships: Array<Record<string, any>> = [];
  const whatsappSubs: Array<Record<string, any>> = [];
  const consentEvents: Array<Record<string, any>> = [];
  const adminAudits: Array<Record<string, any>> = [];

  beforeEach(() => {
    memberships.length = 0;
    whatsappSubs.length = 0;
    consentEvents.length = 0;
    adminAudits.length = 0;

    process.env.ADMIN_USERNAME = 'admin';
    process.env.ADMIN_PASSWORD = TEST_ADMIN_PASSWORD;
    process.env.ADMIN_SECRET = TEST_ADMIN_SECRET;
    process.env.WHATSAPP_DATA_ENCRYPTION_KEY = TEST_DATA_KEY;

    vi.spyOn(prisma.razorpayMembership, 'findFirst').mockImplementation((async (args: any) => {
      const w = args?.where || {};
      return (
        memberships.find((m) => {
          if (w.phoneHash && m.phoneHash !== w.phoneHash) return false;
          if (w.status && m.status !== w.status) return false;
          if ('accessRevokedReason' in w && w.accessRevokedReason === null && m.accessRevokedReason !== null) {
            return false;
          }
          if (w.currentPeriodEnd?.gt && (!(m.currentPeriodEnd instanceof Date) || m.currentPeriodEnd <= w.currentPeriodEnd.gt)) {
            return false;
          }
          return true;
        }) ?? null
      );
    }) as any);

    vi.spyOn(prisma.razorpayMembership, 'findMany').mockImplementation((async () => {
      return memberships.map((m) => ({
        ...m,
        resultDeliveries: [],
      }));
    }) as any);

    vi.spyOn(prisma.razorpayMembership, 'findUnique').mockImplementation((async (args: any) => {
      return memberships.find((m) => m.id === args?.where?.id) ?? null;
    }) as any);

    vi.spyOn(prisma.razorpayMembership, 'create').mockImplementation((async (args: any) => {
      const row = {
        id: `mem_manual_${memberships.length + 1}`,
        createdAt: new Date(),
        updatedAt: new Date(),
        razorpayCustomerId: null,
        watchlistUserId: null,
        latestPaymentId: null,
        lastPaymentStatus: null,
        lastWebhookAt: null,
        lastEventAt: null,
        lastEventType: null,
        cancelledAt: null,
        pausedAt: null,
        haltedAt: null,
        expiredAt: null,
        refundedAt: null,
        disputedAt: null,
        ...args.data,
      };
      memberships.push(row);
      return row;
    }) as any);

    vi.spyOn(prisma.whatsappSubscription, 'upsert').mockImplementation((async (args: any) => {
      const existing = whatsappSubs.find((s) => s.phoneHash === args.where.phoneHash);
      if (existing) {
        Object.assign(existing, args.update, { updatedAt: new Date() });
        return existing;
      }
      const row = {
        id: `ws_${whatsappSubs.length + 1}`,
        createdAt: new Date(),
        updatedAt: new Date(),
        ...args.create,
      };
      whatsappSubs.push(row);
      return row;
    }) as any);

    vi.spyOn(prisma.whatsappSubscription, 'findMany').mockImplementation((async () => {
      return [...whatsappSubs];
    }) as any);

    vi.spyOn(prisma.whatsappSubscription, 'findUnique').mockImplementation((async (args: any) => {
      return whatsappSubs.find((s) => s.phoneHash === args?.where?.phoneHash) ?? null;
    }) as any);

    vi.spyOn(prisma.whatsappConsentEvent, 'create').mockImplementation((async (args: any) => {
      const row = { id: `ce_${consentEvents.length + 1}`, createdAt: new Date(), ...args.data };
      consentEvents.push(row);
      return row;
    }) as any);

    vi.spyOn(prisma.whatsappConsentEvent, 'findMany').mockImplementation((async () => {
      return [...consentEvents];
    }) as any);

    vi.spyOn(prisma.whatsappAdminActionAudit, 'create').mockImplementation((async (args: any) => {
      const row = { id: `aud_${adminAudits.length + 1}`, createdAt: new Date(), ...args.data };
      adminAudits.push(row);
      return row;
    }) as any);

    vi.spyOn(prisma.whatsappAdminActionAudit, 'findMany').mockImplementation((async () => {
      return [...adminAudits];
    }) as any);

    vi.spyOn(prisma.razorpayMembershipPayment, 'findMany').mockResolvedValue([] as any);
    vi.spyOn(prisma.razorpayWebhookEvent, 'findMany').mockResolvedValue([] as any);
    vi.spyOn(prisma.whatsappResultDelivery, 'findMany').mockResolvedValue([] as any);
  });

  afterEach(() => {
    vi.restoreAllMocks();
    process.env = { ...ORIGINAL_ENV };
  });

  it('requires admin auth and same-origin protection', async () => {
    const start = new Date().toISOString();
    const end = new Date(Date.now() + 30 * 86400_000).toISOString();

    const unauthRes = await callRoute(
      subscribersPostHandler,
      new Request('https://www.keraladraws.com/api/admin/whatsapp-subscribers', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          phone: '+919876541223',
          startDate: start,
          paidThroughDate: end,
          explicitConsent: true,
        }),
      }),
    );
    expect(unauthRes.status).toBe(401);

    const token = createSessionToken();
    const csrfRes = await callRoute(
      subscribersPostHandler,
      new Request('https://www.keraladraws.com/api/admin/whatsapp-subscribers', {
        method: 'POST',
        headers: makeCookieHeaders(token, 'https://evil.example'),
        body: JSON.stringify({
          phone: '+919876541223',
          startDate: start,
          paidThroughDate: end,
          explicitConsent: true,
        }),
      }),
    );
    expect(csrfRes.status).toBe(403);
  });

  it('validates international phone format, date range, and explicit consent', async () => {
    const token = createSessionToken();
    const start = new Date('2026-12-20T00:00:00.000Z').toISOString();
    const end = new Date('2027-01-20T00:00:00.000Z').toISOString();

    // Missing country code
    const badPhoneRes = await callRoute(
      subscribersPostHandler,
      new Request('https://www.keraladraws.com/api/admin/whatsapp-subscribers', {
        method: 'POST',
        headers: makeCookieHeaders(token),
        body: JSON.stringify({
          phone: '9876541223',
          startDate: start,
          paidThroughDate: end,
          explicitConsent: true,
        }),
      }),
    );
    expect(badPhoneRes.status).toBe(400);

    // Paid-through date before start date
    const badDatesRes = await callRoute(
      subscribersPostHandler,
      new Request('https://www.keraladraws.com/api/admin/whatsapp-subscribers', {
        method: 'POST',
        headers: makeCookieHeaders(token),
        body: JSON.stringify({
          phone: '+919876541223',
          startDate: end,
          paidThroughDate: start,
          explicitConsent: true,
        }),
      }),
    );
    expect(badDatesRes.status).toBe(400);

    // Missing explicit consent
    const noConsentRes = await callRoute(
      subscribersPostHandler,
      new Request('https://www.keraladraws.com/api/admin/whatsapp-subscribers', {
        method: 'POST',
        headers: makeCookieHeaders(token),
        body: JSON.stringify({
          phone: '+919876541223',
          startDate: start,
          paidThroughDate: end,
          explicitConsent: false,
        }),
      }),
    );
    expect(noConsentRes.status).toBe(400);
    expect(memberships).toHaveLength(0);
  });

  it('creates encrypted manual subscriber without fake Razorpay ID, blocks duplicates, audits creation, and appears in directory & detail views', async () => {
    const token = createSessionToken();
    const rawPhone = '+919876541223';
    const start = new Date(Date.now() - 86400_000).toISOString();
    const end = new Date(Date.now() + 30 * 86400_000).toISOString();

    const createRes = await callRoute(
      subscribersPostHandler,
      new Request('https://www.keraladraws.com/api/admin/whatsapp-subscribers', {
        method: 'POST',
        headers: makeCookieHeaders(token),
        body: JSON.stringify({
          phone: rawPhone,
          name: 'Ravi Kumar',
          email: 'ravi@example.com',
          startDate: start,
          paidThroughDate: end,
          adminNote: 'Paid via direct UPI',
          explicitConsent: true,
        }),
      }),
    );
    expect(createRes.status).toBe(201);
    const createdBody = await createRes.json();
    expect(createdBody.success).toBe(true);
    expect(createdBody.subscriber.source).toBe('MANUAL');
    expect(createdBody.subscriber.razorpaySubscriptionId).toBeNull();
    expect(createdBody.subscriber.maskedPhone).toBe(maskWhatsAppPhone(rawPhone));
    expect(JSON.stringify(createdBody)).not.toContain(rawPhone);

    // Stored encrypted at rest with keyed lookup hash
    expect(memberships).toHaveLength(1);
    const stored = memberships[0]!;
    expect(stored.source).toBe('MANUAL');
    expect(stored.razorpaySubscriptionId).toBeNull();
    expect(stored.phoneEncrypted).not.toContain(rawPhone);
    expect(await decryptWhatsAppPhone(stored.phoneEncrypted, TEST_DATA_KEY)).toBe(rawPhone);
    expect(stored.phoneHash).toBe(await hashWhatsAppPhone(rawPhone, TEST_DATA_KEY));

    // Consent and audit trail recorded without raw phone/email leakage
    expect(consentEvents).toHaveLength(1);
    expect(consentEvents[0]).toMatchObject({ action: 'OPT_IN', source: 'ADMIN_MANUAL' });
    expect(adminAudits).toHaveLength(1);
    expect(adminAudits[0]).toMatchObject({
      actionType: 'MANUAL_SUBSCRIBER_CREATE',
      membershipId: stored.id,
      outcome: 'COMPLETED',
    });
    expect(JSON.stringify(adminAudits[0])).not.toContain(rawPhone);
    expect(JSON.stringify(adminAudits[0])).not.toContain('ravi@example.com');

    // Duplicate active membership rejected
    const dupRes = await callRoute(
      subscribersPostHandler,
      new Request('https://www.keraladraws.com/api/admin/whatsapp-subscribers', {
        method: 'POST',
        headers: makeCookieHeaders(token),
        body: JSON.stringify({
          phone: rawPhone,
          startDate: start,
          paidThroughDate: end,
          explicitConsent: true,
        }),
      }),
    );
    expect(dupRes.status).toBe(409);

    // Appears in directory
    const dirRes = await callRoute(
      subscribersGetHandler,
      new Request('https://www.keraladraws.com/api/admin/whatsapp-subscribers', {
        method: 'GET',
        headers: { Cookie: `${ADMIN_SESSION_COOKIE}=${encodeURIComponent(token)}` },
      }),
    );
    expect(dirRes.status).toBe(200);
    const dirBody = await dirRes.json();
    expect(dirBody.subscribers).toHaveLength(1);
    expect(dirBody.subscribers[0]).toMatchObject({
      id: stored.id,
      source: 'MANUAL',
      razorpaySubscriptionId: null,
      planName: 'Manual',
      eligible: true,
      maskedPhone: maskWhatsAppPhone(rawPhone),
      customerName: 'Ravi Kumar',
    });

    // Appears in detail view with Manual timeline entry
    const detailRes = await callRoute(
      subscriberDetailGetHandler,
      new Request(`https://www.keraladraws.com/api/admin/whatsapp-subscribers/${stored.id}`, {
        method: 'GET',
        headers: { Cookie: `${ADMIN_SESSION_COOKIE}=${encodeURIComponent(token)}` },
      }),
      { id: stored.id },
    );
    expect(detailRes.status).toBe(200);
    const detailBody = await detailRes.json();
    expect(detailBody.subscriber.source).toBe('MANUAL');
    expect(detailBody.subscriber.razorpaySubscriptionId).toBeNull();
    expect(detailBody.subscriber.adminNote).toBe('Paid via direct UPI');
    expect(detailBody.timeline.some((t: any) => t.title === 'Manually added by admin')).toBe(true);
  });
});
