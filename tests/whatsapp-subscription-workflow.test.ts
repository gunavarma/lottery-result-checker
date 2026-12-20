import { describe, it, expect, beforeEach, afterEach, vi } from 'vitest';
import crypto from 'node:crypto';
import { prisma } from '@/lib/prisma';
import {
  decryptWhatsAppPhone,
  encryptWhatsAppPhone,
  hashWhatsAppPhone,
  normalizeWhatsAppPhone,
} from '@/lib/whatsapp/phone-privacy';
import {
  buildCustomerMembershipSummary,
  evaluateMembershipEligibility,
} from '@/lib/whatsapp/membership';
import {
  verifyRazorpayWebhookSignatureDetailed,
} from '@/lib/razorpay';
import {
  dispatchQueuedWhatsappResultTemplates,
  enqueueOfficialDrawWhatsappResults,
  safeRetryWhatsappDelivery,
} from '@/lib/whatsapp/result-template';
import { POST as createSubscriptionHandler } from '@/astro/pages/api/razorpay/create-subscription';
import { POST as verifySubscriptionHandler } from '@/astro/pages/api/razorpay/verify-subscription';
import { POST as razorpayWebhookHandler } from '@/astro/pages/api/webhooks/razorpay';
import { POST as whatsappWebhookHandler } from '@/astro/pages/api/webhooks/whatsapp';
import { POST as whatsappOptOutHandler } from '@/astro/pages/api/whatsapp/opt-out';
import { GET as subscriptionStatusHandler } from '@/astro/pages/api/whatsapp/subscription-status';
import { GET as adminDeliveriesGetHandler, POST as adminDeliveriesPostHandler } from '@/astro/pages/api/admin/whatsapp-deliveries';
import { callRoute } from './helpers/astro-route';

const TEST_DATA_KEY = Buffer.alloc(32, 7).toString('base64');
const TEST_RAZORPAY_KEY_ID = 'rzp_test_1234567890abcdef';
const TEST_RAZORPAY_KEY_SECRET = 'secret_test_1234567890abcdef';
const TEST_RAZORPAY_WEBHOOK_SECRET = 'whsec_test_1234567890abcdef';
const LIVE_RAZORPAY_WEBHOOK_SECRET = 'whsec_live_1234567890abcdef';
const TEST_WHATSAPP_APP_SECRET = 'meta_app_secret_1234567890abcdef';
const TEST_ADMIN_SECRET = 'admin_secret_1234567890abcdef';

function signRazorpayWebhook(body: string, secret: string): string {
  return crypto.createHmac('sha256', secret).update(body).digest('hex');
}

function signMetaWebhook(body: string, secret: string): string {
  return `sha256=${crypto.createHmac('sha256', secret).update(body).digest('hex')}`;
}

type MockStore = {
  memberships: Array<Record<string, any>>;
  payments: Array<Record<string, any>>;
  webhookEvents: Array<Record<string, any>>;
  whatsappSubs: Array<Record<string, any>>;
  deliveries: Array<Record<string, any>>;
  draws: Array<Record<string, any>>;
  watchlist: Array<Record<string, any>>;
};

function matchesWhere(row: Record<string, any>, where: Record<string, any> | undefined): boolean {
  if (!where) return true;
  for (const [key, condition] of Object.entries(where)) {
    if (condition === undefined) continue;
    const val = row[key];
    if (condition === null) {
      if (val !== null && val !== undefined) return false;
      continue;
    }
    if (typeof condition === 'object' && !(condition instanceof Date)) {
      if ('in' in condition && !condition.in.includes(val)) return false;
      if ('not' in condition) {
        if (condition.not === null) {
          if (val === null || val === undefined) return false;
        } else if (val === condition.not) {
          return false;
        }
      }
      if ('gt' in condition && (!(val instanceof Date) || val <= condition.gt)) return false;
      if ('gte' in condition && (!(val instanceof Date) || val < condition.gte)) return false;
      if ('lt' in condition && (!(val instanceof Date) || val >= condition.lt)) return false;
      if ('lte' in condition && (!(val instanceof Date) || val > condition.lte)) return false;
      continue;
    }
    if (val !== condition) return false;
  }
  return true;
}

function applyUpdateData(row: Record<string, any>, data: Record<string, any>): Record<string, any> {
  const next: Record<string, any> = { ...row, updatedAt: new Date() };
  for (const [key, value] of Object.entries(data)) {
    if (value === undefined) continue;
    if (value && typeof value === 'object' && !(value instanceof Date) && 'increment' in value) {
      next[key] = Number(next[key] || 0) + Number((value as { increment: number }).increment);
    } else {
      next[key] = value;
    }
  }
  return next;
}

function installInMemoryPrisma(store: MockStore) {
  let seq = 1;
  const nextId = (prefix: string) => `${prefix}_${seq++}`;

  const txClient: any = {};

  const membershipModel = {
    findUnique: vi.fn(async ({ where, select }: any) => {
      const found = store.memberships.find((m) =>
        (where.id && m.id === where.id) ||
        (where.razorpaySubscriptionId && m.razorpaySubscriptionId === where.razorpaySubscriptionId),
      );
      if (!found) return null;
      if (!select) return { ...found };
      const picked: any = {};
      for (const k of Object.keys(select)) {
        if (k === 'resultDeliveries') {
          picked.resultDeliveries = store.deliveries
            .filter((d) => d.membershipId === found.id)
            .slice(-1);
        } else if (select[k]) {
          picked[k] = found[k];
        }
      }
      return picked;
    }),
    findFirst: vi.fn(async ({ where }: any) => {
      const found = store.memberships.find((m) => matchesWhere(m, where));
      return found ? { ...found } : null;
    }),
    findMany: vi.fn(async ({ where }: any) => {
      return store.memberships.filter((m) => matchesWhere(m, where)).map((m) => ({ ...m }));
    }),
    create: vi.fn(async ({ data }: any) => {
      const row = {
        id: nextId('mem'),
        latestPaymentId: null,
        lastPaymentStatus: null,
        currentPeriodStart: null,
        currentPeriodEnd: null,
        whatsappOptedIn: true,
        consentedAt: null,
        whatsappOptedOutAt: null,
        lastWebhookAt: null,
        lastEventAt: null,
        lastEventType: null,
        cancelledAt: null,
        pausedAt: null,
        haltedAt: null,
        expiredAt: null,
        refundedAt: null,
        disputedAt: null,
        accessRevokedReason: null,
        createdAt: new Date(),
        updatedAt: new Date(),
        ...data,
      };
      store.memberships.push(row);
      return { ...row };
    }),
    update: vi.fn(async ({ where, data }: any) => {
      const idx = store.memberships.findIndex((m) =>
        (where.id && m.id === where.id) ||
        (where.razorpaySubscriptionId && m.razorpaySubscriptionId === where.razorpaySubscriptionId),
      );
      if (idx === -1) throw new Error('Membership not found');
      store.memberships[idx] = applyUpdateData(store.memberships[idx], data);
      return { ...store.memberships[idx] };
    }),
    updateMany: vi.fn(async ({ where, data }: any) => {
      let count = 0;
      store.memberships = store.memberships.map((m) => {
        if (matchesWhere(m, where)) {
          count += 1;
          return applyUpdateData(m, data);
        }
        return m;
      });
      return { count };
    }),
    groupBy: vi.fn(async () => {
      const counts = new Map<string, number>();
      for (const m of store.memberships) counts.set(m.status, (counts.get(m.status) || 0) + 1);
      return Array.from(counts.entries()).map(([status, count]) => ({ status, _count: { _all: count } }));
    }),
  };

  const paymentModel = {
    findUnique: vi.fn(async ({ where, select }: any) => {
      const found = store.payments.find((p) => p.razorpayPaymentId === where.razorpayPaymentId);
      if (!found) return null;
      if (select?.membership) {
        const mem = store.memberships.find((m) => m.id === found.membershipId) || null;
        return { ...found, membership: mem ? { ...mem } : null };
      }
      return { ...found };
    }),
    upsert: vi.fn(async ({ where, update, create }: any) => {
      const idx = store.payments.findIndex((p) => p.razorpayPaymentId === where.razorpayPaymentId);
      if (idx >= 0) {
        store.payments[idx] = applyUpdateData(store.payments[idx], update);
        return { ...store.payments[idx] };
      }
      const row = { id: nextId('pay'), createdAt: new Date(), updatedAt: new Date(), ...create };
      store.payments.push(row);
      return { ...row };
    }),
  };

  const webhookEventModel = {
    create: vi.fn(async ({ data }: any) => {
      if (store.webhookEvents.some((ev) => ev.eventId === data.eventId)) {
        const err: any = new Error('Unique constraint failed on eventId');
        err.code = 'P2002';
        throw err;
      }
      const row = { id: nextId('wh'), createdAt: new Date(), ...data };
      store.webhookEvents.push(row);
      return { ...row };
    }),
    update: vi.fn(async ({ where, data }: any) => {
      const idx = store.webhookEvents.findIndex((ev) => ev.eventId === where.eventId);
      if (idx === -1) throw new Error('Webhook event not found');
      store.webhookEvents[idx] = applyUpdateData(store.webhookEvents[idx], data);
      return { ...store.webhookEvents[idx] };
    }),
    findMany: vi.fn(async () => [...store.webhookEvents]),
  };

  const whatsappSubModel = {
    findUnique: vi.fn(async ({ where }: any) => {
      const found = store.whatsappSubs.find((s) => s.phoneHash === where.phoneHash);
      return found ? { ...found } : null;
    }),
    findMany: vi.fn(async ({ where }: any) => {
      return store.whatsappSubs.filter((s) => matchesWhere(s, where)).map((s) => ({ ...s }));
    }),
    upsert: vi.fn(async ({ where, update, create }: any) => {
      const idx = store.whatsappSubs.findIndex((s) => s.phoneHash === where.phoneHash);
      if (idx >= 0) {
        store.whatsappSubs[idx] = applyUpdateData(store.whatsappSubs[idx], update);
        return { ...store.whatsappSubs[idx] };
      }
      const row = { id: nextId('wsub'), createdAt: new Date(), updatedAt: new Date(), ...create };
      store.whatsappSubs.push(row);
      return { ...row };
    }),
    deleteMany: vi.fn(async ({ where }: any) => {
      const before = store.whatsappSubs.length;
      store.whatsappSubs = store.whatsappSubs.filter((s) => !matchesWhere(s, where));
      return { count: before - store.whatsappSubs.length };
    }),
  };

  const deliveryModel = {
    createMany: vi.fn(async ({ data, skipDuplicates }: any) => {
      let count = 0;
      for (const item of data) {
        const dup = store.deliveries.some(
          (d) => d.drawId === item.drawId && d.membershipId === item.membershipId,
        );
        if (dup) {
          if (skipDuplicates) continue;
          const err: any = new Error('Duplicate');
          err.code = 'P2002';
          throw err;
        }
        store.deliveries.push({
          id: nextId('del'),
          status: 'QUEUED',
          providerStatus: null,
          providerStatusAt: null,
          attemptCount: 0,
          manualRetryCount: 0,
          nextAttemptAt: new Date(),
          lastAttemptAt: null,
          claimedAt: null,
          sentAt: null,
          deliveredAt: null,
          readAt: null,
          providerMessageId: null,
          errorCode: null,
          errorMessage: null,
          createdAt: new Date(),
          updatedAt: new Date(),
          ...item,
        });
        count += 1;
      }
      return { count };
    }),
    findMany: vi.fn(async ({ where }: any) => {
      return store.deliveries
        .filter((d) => matchesWhere(d, where))
        .map((d) => ({
          ...d,
          draw: store.draws.find((dr) => dr.id === d.drawId),
          membership: store.memberships.find((m) => m.id === d.membershipId),
        }));
    }),
    findFirst: vi.fn(async ({ where }: any) => {
      const found = store.deliveries.find((d) => matchesWhere(d, where));
      return found ? { ...found } : null;
    }),
    findUnique: vi.fn(async ({ where }: any) => {
      const found = store.deliveries.find((d) => d.id === where.id);
      if (!found) return null;
      return {
        ...found,
        draw: store.draws.find((dr) => dr.id === found.drawId),
        membership: store.memberships.find((m) => m.id === found.membershipId),
      };
    }),
    update: vi.fn(async ({ where, data }: any) => {
      const idx = store.deliveries.findIndex((d) => d.id === where.id);
      if (idx === -1) throw new Error('Delivery not found');
      store.deliveries[idx] = applyUpdateData(store.deliveries[idx], data);
      return { ...store.deliveries[idx] };
    }),
    updateMany: vi.fn(async ({ where, data }: any) => {
      let count = 0;
      store.deliveries = store.deliveries.map((d) => {
        if (matchesWhere(d, where)) {
          count += 1;
          return applyUpdateData(d, data);
        }
        return d;
      });
      return { count };
    }),
    groupBy: vi.fn(async () => {
      const counts = new Map<string, number>();
      for (const d of store.deliveries) counts.set(d.status, (counts.get(d.status) || 0) + 1);
      return Array.from(counts.entries()).map(([status, count]) => ({ status, _count: { _all: count } }));
    }),
  };

  const drawModel = {
    findUnique: vi.fn(async ({ where }: any) => {
      const found = store.draws.find((d) => d.id === where.id);
      return found ? { ...found } : null;
    }),
  };

  const watchlistModel = {
    findMany: vi.fn(async ({ where }: any) => {
      return store.watchlist.filter((w) => matchesWhere(w, where));
    }),
  };

  Object.assign(txClient, {
    razorpayMembership: membershipModel,
    razorpayMembershipPayment: paymentModel,
    razorpayWebhookEvent: webhookEventModel,
    whatsappSubscription: whatsappSubModel,
    whatsappResultDelivery: deliveryModel,
    draw: drawModel,
    ticketWatchlist: watchlistModel,
  });

  vi.spyOn(prisma, '$transaction').mockImplementation(async (fn: any) => fn(txClient));
  Object.defineProperty(prisma, 'razorpayMembership', { value: membershipModel, configurable: true });
  Object.defineProperty(prisma, 'razorpayMembershipPayment', { value: paymentModel, configurable: true });
  Object.defineProperty(prisma, 'razorpayWebhookEvent', { value: webhookEventModel, configurable: true });
  Object.defineProperty(prisma, 'whatsappSubscription', { value: whatsappSubModel, configurable: true });
  Object.defineProperty(prisma, 'whatsappResultDelivery', { value: deliveryModel, configurable: true });
  Object.defineProperty(prisma, 'draw', { value: drawModel, configurable: true });
  Object.defineProperty(prisma, 'ticketWatchlist', { value: watchlistModel, configurable: true });
  Object.defineProperty(prisma, 'whatsappConsentEvent', {
    value: { create: vi.fn(async ({ data }: any) => data), findMany: vi.fn(async () => []) },
    configurable: true,
  });
  Object.defineProperty(prisma, 'whatsappAdminActionAudit', {
    value: { create: vi.fn(async ({ data }: any) => data), findMany: vi.fn(async () => []) },
    configurable: true,
  });
  Object.defineProperty(prisma, 'webhookHealth', {
    value: { upsert: vi.fn(async ({ create }: any) => create), findMany: vi.fn(async () => []) },
    configurable: true,
  });
}

describe('WhatsApp Subscription & Razorpay Integration Workflow', () => {
  let store: MockStore;

  beforeEach(() => {
    store = {
      memberships: [],
      payments: [],
      webhookEvents: [],
      whatsappSubs: [],
      deliveries: [],
      draws: [],
      watchlist: [],
    };
    installInMemoryPrisma(store);

    vi.stubEnv('NODE_ENV', 'test');
    vi.stubEnv('WHATSAPP_DATA_ENCRYPTION_KEY', TEST_DATA_KEY);
    vi.stubEnv('WHATSAPP_ACCESS_TOKEN', 'EAA_test_token_do_not_send_live');
    vi.stubEnv('WHATSAPP_PHONE_NUMBER_ID', '100200300400');
    vi.stubEnv('WHATSAPP_APP_SECRET', TEST_WHATSAPP_APP_SECRET);
    vi.stubEnv('RAZORPAY_USE_TEST_MODE', 'true');
    vi.stubEnv('RAZORPAY_TEST_KEY_ID', TEST_RAZORPAY_KEY_ID);
    vi.stubEnv('RAZORPAY_TEST_KEY_SECRET', TEST_RAZORPAY_KEY_SECRET);
    vi.stubEnv('RAZORPAY_TEST_WEBHOOK_SECRET', TEST_RAZORPAY_WEBHOOK_SECRET);
    vi.stubEnv('RAZORPAY_WEBHOOK_SECRET', LIVE_RAZORPAY_WEBHOOK_SECRET);
    vi.stubEnv('RAZORPAY_TEST_NEW_YEAR_PLAN_ID', 'plan_test_new_year');
    vi.stubEnv('RAZORPAY_TEST_STANDARD_PLAN_ID', 'plan_test_standard');
    vi.stubEnv('RAZORPAY_TEST_ANNUAL_PLAN_ID', 'plan_test_annual');
    vi.stubEnv('ADMIN_SECRET', TEST_ADMIN_SECRET);
  });

  afterEach(() => {
    vi.unstubAllEnvs();
    vi.restoreAllMocks();
  });

  it('encrypts WhatsApp phone numbers and hashes consistently for keyed lookup', async () => {
    const phone = normalizeWhatsAppPhone('+91 98765-43210');
    expect(phone).toBe('+919876543210');
    const hash1 = await hashWhatsAppPhone(phone!, TEST_DATA_KEY);
    const hash2 = await hashWhatsAppPhone(phone!, TEST_DATA_KEY);
    expect(hash1).toBe(hash2);

    const encrypted = await encryptWhatsAppPhone(phone!, TEST_DATA_KEY);
    expect(encrypted).not.toContain('9876543210');
    expect(await decryptWhatsAppPhone(encrypted, TEST_DATA_KEY)).toBe('+919876543210');
  });

  it('validates Razorpay webhook signatures strictly by active mode', () => {
    const body = JSON.stringify({ event: 'subscription.activated' });
    const testSig = signRazorpayWebhook(body, TEST_RAZORPAY_WEBHOOK_SECRET);
    const liveSig = signRazorpayWebhook(body, LIVE_RAZORPAY_WEBHOOK_SECRET);

    expect(verifyRazorpayWebhookSignatureDetailed(body, testSig)).toEqual({ valid: true, mode: 'test' });
    expect(verifyRazorpayWebhookSignatureDetailed(body, liveSig)).toEqual({ valid: false, mode: null });

    vi.stubEnv('RAZORPAY_USE_TEST_MODE', 'false');
    expect(verifyRazorpayWebhookSignatureDetailed(body, testSig)).toEqual({ valid: false, mode: null });
    expect(verifyRazorpayWebhookSignatureDetailed(body, liveSig)).toEqual({ valid: true, mode: 'live' });
  });

  it('does NOT activate notifications on checkout creation or client verification alone', async () => {
    vi.spyOn(globalThis, 'fetch').mockResolvedValueOnce(
      new Response(JSON.stringify({ id: 'sub_test_001', status: 'created' }), { status: 200 }),
    );

    const createReq = new Request('http://localhost:3000/api/razorpay/create-subscription', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', origin: 'http://localhost:3000' },
      body: JSON.stringify({
        plan: 'new_year',
        phone: '+91 98765 00001',
        watchlistUserId: 'dev_abc123',
        whatsappConsent: true,
        recurringConsent: true,
        website: '',
      }),
    });

    const createRes = await callRoute(createSubscriptionHandler, createReq);
    expect(createRes.status).toBe(200);
    const createdJson = await createRes.json();
    expect(createdJson.subscription_id).toBe('sub_test_001');
    expect(store.memberships[0].status).toBe('CREATED');
    expect(store.memberships[0].currentPeriodEnd).toBeNull();
    expect(createRes.headers.get('set-cookie')).toContain('kd_membership_session=');

    const paymentId = 'pay_test_001';
    const sig = crypto
      .createHmac('sha256', TEST_RAZORPAY_KEY_SECRET)
      .update(`${paymentId}|sub_test_001`)
      .digest('hex');

    const verifyReq = new Request('http://localhost:3000/api/razorpay/verify-subscription', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', origin: 'http://localhost:3000' },
      body: JSON.stringify({
        razorpay_payment_id: paymentId,
        razorpay_subscription_id: 'sub_test_001',
        razorpay_signature: sig,
      }),
    });
    const verifyRes = await callRoute(verifySubscriptionHandler, verifyReq);
    expect(verifyRes.status).toBe(200);
    const verifiedJson = await verifyRes.json();
    expect(verifiedJson.status).toBe('AUTHENTICATED');
    expect(verifiedJson.subscription.notificationsActive).toBe(false);
    expect(store.memberships[0].status).toBe('AUTHENTICATED');
  });

  it('rejects invalid webhook signatures, deduplicates identical event IDs, and resists out-of-order events', async () => {
    const phone = '+919876500002';
    const phoneHash = await hashWhatsAppPhone(phone, TEST_DATA_KEY);
    const phoneEncrypted = await encryptWhatsAppPhone(phone, TEST_DATA_KEY);
    const t0 = Math.floor(Date.now() / 1000);
    const futureEnd = t0 + 30 * 86400;

    store.memberships.push({
      id: 'mem_1',
      phoneHash,
      phoneEncrypted,
      planCode: 'new_year',
      planId: 'plan_test_new_year',
      razorpaySubscriptionId: 'sub_order_1',
      status: 'CREATED',
      latestPaymentId: null,
      lastPaymentStatus: null,
      currentPeriodStart: null,
      currentPeriodEnd: null,
      whatsappOptedIn: true,
      consentedAt: new Date((t0 - 10) * 1000),
      whatsappOptedOutAt: null,
      lastEventAt: null,
      accessRevokedReason: null,
    });

    const badReq = new Request('http://localhost:3000/api/webhooks/razorpay', {
      method: 'POST',
      headers: { 'x-razorpay-signature': 'deadbeef', 'x-razorpay-event-id': 'evt_bad' },
      body: JSON.stringify({ event: 'subscription.activated' }),
    });
    expect((await callRoute(razorpayWebhookHandler, badReq)).status).toBe(401);

    // 1. Activate at t0 + 10
    const actBody = JSON.stringify({
      event: 'subscription.activated',
      created_at: t0 + 10,
      payload: {
        subscription: { entity: { id: 'sub_order_1', status: 'active', current_start: t0, current_end: futureEnd } },
        payment: { entity: { id: 'pay_1', subscription_id: 'sub_order_1', status: 'captured', amount: 5000 } },
      },
    });
    const actRes1 = await callRoute(
      razorpayWebhookHandler,
      new Request('http://localhost:3000/api/webhooks/razorpay', {
        method: 'POST',
        headers: {
          'x-razorpay-signature': signRazorpayWebhook(actBody, TEST_RAZORPAY_WEBHOOK_SECRET),
          'x-razorpay-event-id': 'evt_act_1',
        },
        body: actBody,
      }),
    );
    expect(actRes1.status).toBe(200);
    expect(store.memberships[0].status).toBe('ACTIVE');
    expect(store.whatsappSubs[0].status).toBe('ACTIVE');

    // 2. Duplicate delivery of evt_act_1 must be a no-op
    const actResDup = await callRoute(
      razorpayWebhookHandler,
      new Request('http://localhost:3000/api/webhooks/razorpay', {
        method: 'POST',
        headers: {
          'x-razorpay-signature': signRazorpayWebhook(actBody, TEST_RAZORPAY_WEBHOOK_SECRET),
          'x-razorpay-event-id': 'evt_act_1',
        },
        body: actBody,
      }),
    );
    expect(actResDup.status).toBe(200);
    expect(store.webhookEvents).toHaveLength(1);

    // 3. Delayed subscription.authenticated (older created_at) must NOT revert ACTIVE -> AUTHENTICATED
    const staleAuthBody = JSON.stringify({
      event: 'subscription.authenticated',
      created_at: t0 + 2,
      payload: {
        subscription: { entity: { id: 'sub_order_1', status: 'authenticated' } },
        payment: { entity: { id: 'pay_1', subscription_id: 'sub_order_1' } },
      },
    });
    await callRoute(
      razorpayWebhookHandler,
      new Request('http://localhost:3000/api/webhooks/razorpay', {
        method: 'POST',
        headers: {
          'x-razorpay-signature': signRazorpayWebhook(staleAuthBody, TEST_RAZORPAY_WEBHOOK_SECRET),
          'x-razorpay-event-id': 'evt_stale_auth',
        },
        body: staleAuthBody,
      }),
    );
    expect(store.memberships[0].status).toBe('ACTIVE');

    // 4. Newer renewal charged at t0 + 20 extends period, and older pending (t0 + 15) cannot deactivate it
    const renewedEnd = futureEnd + 30 * 86400;
    const chargedBody = JSON.stringify({
      event: 'subscription.charged',
      created_at: t0 + 20,
      payload: {
        subscription: { entity: { id: 'sub_order_1', status: 'active', current_start: futureEnd, current_end: renewedEnd } },
        payment: { entity: { id: 'pay_2', subscription_id: 'sub_order_1', status: 'captured', amount: 5000 } },
      },
    });
    await callRoute(
      razorpayWebhookHandler,
      new Request('http://localhost:3000/api/webhooks/razorpay', {
        method: 'POST',
        headers: {
          'x-razorpay-signature': signRazorpayWebhook(chargedBody, TEST_RAZORPAY_WEBHOOK_SECRET),
          'x-razorpay-event-id': 'evt_charged_2',
        },
        body: chargedBody,
      }),
    );
    expect(store.memberships[0].currentPeriodEnd.getTime()).toBe(renewedEnd * 1000);

    const stalePendingBody = JSON.stringify({
      event: 'subscription.pending',
      created_at: t0 + 15,
      payload: {
        subscription: { entity: { id: 'sub_order_1', status: 'pending' } },
      },
    });
    await callRoute(
      razorpayWebhookHandler,
      new Request('http://localhost:3000/api/webhooks/razorpay', {
        method: 'POST',
        headers: {
          'x-razorpay-signature': signRazorpayWebhook(stalePendingBody, TEST_RAZORPAY_WEBHOOK_SECRET),
          'x-razorpay-event-id': 'evt_stale_pending',
        },
        body: stalePendingBody,
      }),
    );
    expect(store.memberships[0].status).toBe('ACTIVE');

    // 5. Cancellation at t0 + 30 stops access, and stale delayed charge (t0 + 25) cannot reactivate it
    const cancelBody = JSON.stringify({
      event: 'subscription.cancelled',
      created_at: t0 + 30,
      payload: { subscription: { entity: { id: 'sub_order_1', status: 'cancelled' } } },
    });
    await callRoute(
      razorpayWebhookHandler,
      new Request('http://localhost:3000/api/webhooks/razorpay', {
        method: 'POST',
        headers: {
          'x-razorpay-signature': signRazorpayWebhook(cancelBody, TEST_RAZORPAY_WEBHOOK_SECRET),
          'x-razorpay-event-id': 'evt_cancel',
        },
        body: cancelBody,
      }),
    );
    expect(store.memberships[0].status).toBe('CANCELLED');

    const staleChargeAfterCancel = JSON.stringify({
      event: 'subscription.charged',
      created_at: t0 + 25,
      payload: {
        subscription: { entity: { id: 'sub_order_1', status: 'active', current_start: t0, current_end: renewedEnd } },
        payment: { entity: { id: 'pay_old', subscription_id: 'sub_order_1', status: 'captured' } },
      },
    });
    await callRoute(
      razorpayWebhookHandler,
      new Request('http://localhost:3000/api/webhooks/razorpay', {
        method: 'POST',
        headers: {
          'x-razorpay-signature': signRazorpayWebhook(staleChargeAfterCancel, TEST_RAZORPAY_WEBHOOK_SECRET),
          'x-razorpay-event-id': 'evt_stale_charge',
        },
        body: staleChargeAfterCancel,
      }),
    );
    expect(store.memberships[0].status).toBe('CANCELLED');
  });

  it('handles unpaid renewals, refunds, chargebacks, and expiry without extending paid period', async () => {
    const phoneHash = await hashWhatsAppPhone('+919876500003', TEST_DATA_KEY);
    const phoneEncrypted = await encryptWhatsAppPhone('+919876500003', TEST_DATA_KEY);
    const t0 = Math.floor(Date.now() / 1000);
    const initialEnd = t0 + 10 * 86400;

    store.memberships.push({
      id: 'mem_refund',
      phoneHash,
      phoneEncrypted,
      planCode: 'standard',
      planId: 'plan_test_standard',
      razorpaySubscriptionId: 'sub_refund_1',
      status: 'ACTIVE',
      latestPaymentId: 'pay_ref_1',
      lastPaymentStatus: 'captured',
      currentPeriodStart: new Date(t0 * 1000),
      currentPeriodEnd: new Date(initialEnd * 1000),
      whatsappOptedIn: true,
      consentedAt: new Date(t0 * 1000),
      whatsappOptedOutAt: null,
      lastEventAt: new Date(t0 * 1000),
      accessRevokedReason: null,
    });
    store.payments.push({
      id: 'payrow_1',
      membershipId: 'mem_refund',
      razorpayPaymentId: 'pay_ref_1',
      razorpaySubscriptionId: 'sub_refund_1',
      status: 'CAPTURED',
      amountPaise: 19900,
    });

    // Unpaid renewal -> pending, period must NOT extend even if payload carries bogus current_end
    const pendingBody = JSON.stringify({
      event: 'subscription.pending',
      created_at: t0 + 5,
      payload: {
        subscription: { entity: { id: 'sub_refund_1', status: 'pending', current_end: initialEnd + 99999 } },
      },
    });
    await callRoute(
      razorpayWebhookHandler,
      new Request('http://localhost:3000/api/webhooks/razorpay', {
        method: 'POST',
        headers: {
          'x-razorpay-signature': signRazorpayWebhook(pendingBody, TEST_RAZORPAY_WEBHOOK_SECRET),
          'x-razorpay-event-id': 'evt_pend_1',
        },
        body: pendingBody,
      }),
    );
    expect(store.memberships[0].status).toBe('PENDING');
    expect(store.memberships[0].currentPeriodEnd.getTime()).toBe(initialEnd * 1000);

    // Refund webhook carrying ONLY refund.entity.payment_id (no subscription_id) revokes membership
    const refundBody = JSON.stringify({
      event: 'refund.processed',
      created_at: t0 + 10,
      payload: {
        refund: { entity: { id: 'rfnd_1', payment_id: 'pay_ref_1', amount: 19900, status: 'processed' } },
      },
    });
    await callRoute(
      razorpayWebhookHandler,
      new Request('http://localhost:3000/api/webhooks/razorpay', {
        method: 'POST',
        headers: {
          'x-razorpay-signature': signRazorpayWebhook(refundBody, TEST_RAZORPAY_WEBHOOK_SECRET),
          'x-razorpay-event-id': 'evt_refund_1',
        },
        body: refundBody,
      }),
    );
    expect(store.memberships[0].status).toBe('REFUNDED');
    expect(store.memberships[0].accessRevokedReason).toBe('REFUNDED');

    // Chargeback (dispute.created -> lost vs won)
    store.memberships.push({
      id: 'mem_disp',
      phoneHash,
      phoneEncrypted,
      planCode: 'standard',
      planId: 'plan_test_standard',
      razorpaySubscriptionId: 'sub_disp_1',
      status: 'ACTIVE',
      latestPaymentId: 'pay_disp_1',
      currentPeriodStart: new Date(t0 * 1000),
      currentPeriodEnd: new Date(initialEnd * 1000),
      whatsappOptedIn: true,
      consentedAt: new Date(t0 * 1000),
      whatsappOptedOutAt: null,
      lastEventAt: new Date(t0 * 1000),
      accessRevokedReason: null,
    });
    store.payments.push({
      id: 'payrow_2',
      membershipId: 'mem_disp',
      razorpayPaymentId: 'pay_disp_1',
      razorpaySubscriptionId: 'sub_disp_1',
      status: 'CAPTURED',
      amountPaise: 19900,
    });

    const disputeBody = JSON.stringify({
      event: 'payment.dispute.created',
      created_at: t0 + 15,
      payload: { dispute: { entity: { id: 'disp_1', payment_id: 'pay_disp_1', status: 'open' } } },
    });
    await callRoute(
      razorpayWebhookHandler,
      new Request('http://localhost:3000/api/webhooks/razorpay', {
        method: 'POST',
        headers: {
          'x-razorpay-signature': signRazorpayWebhook(disputeBody, TEST_RAZORPAY_WEBHOOK_SECRET),
          'x-razorpay-event-id': 'evt_disp_1',
        },
        body: disputeBody,
      }),
    );
    expect(store.memberships[1].status).toBe('DISPUTED');
    expect(evaluateMembershipEligibility(store.memberships[1] as any, null).eligible).toBe(false);

    const disputeWonBody = JSON.stringify({
      event: 'payment.dispute.won',
      created_at: t0 + 20,
      payload: { dispute: { entity: { id: 'disp_1', payment_id: 'pay_disp_1', status: 'won' } } },
    });
    await callRoute(
      razorpayWebhookHandler,
      new Request('http://localhost:3000/api/webhooks/razorpay', {
        method: 'POST',
        headers: {
          'x-razorpay-signature': signRazorpayWebhook(disputeWonBody, TEST_RAZORPAY_WEBHOOK_SECRET),
          'x-razorpay-event-id': 'evt_disp_won',
        },
        body: disputeWonBody,
      }),
    );
    expect(store.memberships[1].status).toBe('ACTIVE');
    expect(evaluateMembershipEligibility(store.memberships[1] as any, null).eligible).toBe(true);
  });

  it('enforces WhatsApp opt-out immediately via Meta webhook and web opt-out', async () => {
    const phone = '+919876500004';
    const phoneHash = await hashWhatsAppPhone(phone, TEST_DATA_KEY);
    const phoneEncrypted = await encryptWhatsAppPhone(phone, TEST_DATA_KEY);
    const future = new Date(Date.now() + 86400_000);

    store.memberships.push({
      id: 'mem_optout',
      phoneHash,
      phoneEncrypted,
      planCode: 'new_year',
      planId: 'plan_test_new_year',
      razorpaySubscriptionId: 'sub_opt_1',
      status: 'ACTIVE',
      currentPeriodEnd: future,
      whatsappOptedIn: true,
      consentedAt: new Date(Date.now() - 10_000),
      whatsappOptedOutAt: null,
      accessRevokedReason: null,
    });
    store.deliveries.push({
      id: 'del_queued_optout',
      drawId: 'draw_1',
      membershipId: 'mem_optout',
      status: 'QUEUED',
      attemptCount: 0,
      nextAttemptAt: new Date(),
      providerMessageId: null,
    });

    const metaStopBody = JSON.stringify({
      entry: [{
        changes: [{
          field: 'messages',
          value: { messages: [{ from: '919876500004', text: { body: 'STOP' } }] },
        }],
      }],
    });
    const stopRes = await callRoute(
      whatsappWebhookHandler,
      new Request('http://localhost:3000/api/webhooks/whatsapp', {
        method: 'POST',
        headers: { 'x-hub-signature-256': signMetaWebhook(metaStopBody, TEST_WHATSAPP_APP_SECRET) },
        body: metaStopBody,
      }),
    );
    expect(stopRes.status).toBe(200);
    expect(store.whatsappSubs[0].status).toBe('INACTIVE');
    expect(store.memberships[0].whatsappOptedOutAt).toBeInstanceOf(Date);
    expect(store.deliveries[0].status).toBe('SKIPPED');
    expect(evaluateMembershipEligibility(store.memberships[0] as any, store.whatsappSubs[0] as any).eligible).toBe(false);

    // Web opt-out also suppresses immediately without leaking existence
    const webOptOutRes = await callRoute(
      whatsappOptOutHandler,
      new Request('http://localhost:3000/api/whatsapp/opt-out', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', origin: 'http://localhost:3000' },
        body: JSON.stringify({ phone: '+91 98765 00004' }),
      }),
    );
    expect(webOptOutRes.status).toBe(200);
  });

  it('deduplicates queued notifications, tracks Meta delivery statuses accurately, and enforces bounded retries + safe admin retry', async () => {
    const phone = '+919876500005';
    const phoneHash = await hashWhatsAppPhone(phone, TEST_DATA_KEY);
    const phoneEncrypted = await encryptWhatsAppPhone(phone, TEST_DATA_KEY);
    const future = new Date(Date.now() + 86400_000);

    store.draws.push({
      id: 'draw_official_1',
      status: 'PUBLISHED',
      drawNumber: 'KN-700',
      drawDate: new Date('2026-12-20T00:00:00Z'),
      verificationLevel: 'OFFICIAL',
      sourceDocumentUrl: 'https://www.lotteryagent.kerala.gov.in/results/item-1',
      lotteryId: 'lot_1',
      lottery: { name: 'Karunya Plus' },
      prizes: [],
    });

    store.memberships.push({
      id: 'mem_send_1',
      phoneHash,
      phoneEncrypted,
      watchlistUserId: null,
      planCode: 'new_year',
      planId: 'plan_test_new_year',
      razorpaySubscriptionId: 'sub_send_1',
      status: 'ACTIVE',
      currentPeriodStart: new Date(Date.now() - 86400_000),
      currentPeriodEnd: future,
      whatsappOptedIn: true,
      consentedAt: new Date(Date.now() - 86400_000),
      whatsappOptedOutAt: null,
      accessRevokedReason: null,
    });

    // Queue twice -> at most one notification created
    expect(await enqueueOfficialDrawWhatsappResults({ drawId: 'draw_official_1', official: true, hasPdf: true })).toBe(1);
    expect(await enqueueOfficialDrawWhatsappResults({ drawId: 'draw_official_1', official: true, hasPdf: true })).toBe(0);

    // 1. Transient error 429 -> schedules retry without marking FAILED
    const fetchSpy = vi.spyOn(globalThis, 'fetch')
      .mockResolvedValueOnce(
        new Response(JSON.stringify({ error: { code: 130429, message: 'Throughput exceeded' } }), { status: 429 }),
      )
      .mockResolvedValueOnce(
        new Response(JSON.stringify({ messages: [{ id: 'wamid.HBgMOTE5ODc2NTAwMDA1FQIAERgS' }] }), { status: 200 }),
      );

    const firstRun = await dispatchQueuedWhatsappResultTemplates(TEST_DATA_KEY);
    expect(firstRun).toEqual({ queued: 1, sent: 0, skipped: 0, retry: 1, failed: 0 });
    expect(store.deliveries[0].status).toBe('QUEUED');
    expect(store.deliveries[0].attemptCount).toBe(1);
    expect(store.deliveries[0].nextAttemptAt.getTime()).toBeGreaterThan(Date.now() - 5000);

    // Make due now and dispatch -> Meta accepts and returns providerMessageId
    store.deliveries[0].nextAttemptAt = new Date(Date.now() - 1000);
    const secondRun = await dispatchQueuedWhatsappResultTemplates(TEST_DATA_KEY);
    expect(secondRun).toEqual({ queued: 1, sent: 1, skipped: 0, retry: 0, failed: 0 });
    expect(fetchSpy).toHaveBeenCalledTimes(2);
    expect(store.deliveries[0].status).toBe('SENT');
    expect(store.deliveries[0].providerStatus).toBe('ACCEPTED');
    expect(store.deliveries[0].providerMessageId).toBe('wamid.HBgMOTE5ODc2NTAwMDA1FQIAERgS');

    // Customer status before Meta 'delivered' webhook must NOT claim delivered/read
    const summaryBeforeDelivered = buildCustomerMembershipSummary(
      { ...(store.memberships[0] as any), lastDelivery: store.deliveries[0] as any },
      null,
    );
    expect(summaryBeforeDelivered.lastDelivery?.label).toBe('Accepted by WhatsApp (delivery confirmation pending)');

    // Safe admin retry MUST REFUSE to resend a delivery that already has providerMessageId
    const refuseAccepted = await safeRetryWhatsappDelivery(store.deliveries[0].id);
    expect(refuseAccepted.ok).toBe(false);
    if (!refuseAccepted.ok) expect(refuseAccepted.status).toBe(409);

    // Meta status webhook updates to delivered -> read
    const deliveredBody = JSON.stringify({
      entry: [{
        changes: [{
          field: 'messages',
          value: { statuses: [{ id: 'wamid.HBgMOTE5ODc2NTAwMDA1FQIAERgS', status: 'delivered', timestamp: '1766188800' }] },
        }],
      }],
    });
    await callRoute(
      whatsappWebhookHandler,
      new Request('http://localhost:3000/api/webhooks/whatsapp', {
        method: 'POST',
        headers: { 'x-hub-signature-256': signMetaWebhook(deliveredBody, TEST_WHATSAPP_APP_SECRET) },
        body: deliveredBody,
      }),
    );
    expect(store.deliveries[0].providerStatus).toBe('DELIVERED');
    expect(store.deliveries[0].deliveredAt).toBeInstanceOf(Date);

    // Permanent failure (131026) fails immediately without retries, and admin safe retry allows re-queueing ONLY because providerMessageId is null
    store.memberships.push({
      id: 'mem_perm_fail',
      phoneHash: await hashWhatsAppPhone('+919876500006', TEST_DATA_KEY),
      phoneEncrypted: await encryptWhatsAppPhone('+919876500006', TEST_DATA_KEY),
      watchlistUserId: null,
      planCode: 'new_year',
      planId: 'plan_test_new_year',
      razorpaySubscriptionId: 'sub_perm_1',
      status: 'ACTIVE',
      currentPeriodStart: new Date(Date.now() - 86400_000),
      currentPeriodEnd: future,
      whatsappOptedIn: true,
      consentedAt: new Date(Date.now() - 86400_000),
      whatsappOptedOutAt: null,
      accessRevokedReason: null,
    });
    store.deliveries.push({
      id: 'del_perm_1',
      drawId: 'draw_official_1',
      membershipId: 'mem_perm_fail',
      status: 'QUEUED',
      attemptCount: 0,
      manualRetryCount: 0,
      nextAttemptAt: new Date(Date.now() - 1000),
      providerMessageId: null,
    });

    fetchSpy.mockResolvedValueOnce(
      new Response(JSON.stringify({ error: { code: 131026, message: 'Message undeliverable' } }), { status: 400 }),
    );
    const permRun = await dispatchQueuedWhatsappResultTemplates(TEST_DATA_KEY);
    expect(permRun.failed).toBe(1);
    expect(store.deliveries[1].status).toBe('FAILED');
    expect(store.deliveries[1].providerMessageId).toBeNull();
    expect(store.deliveries[1].attemptCount).toBe(1);

    // Admin endpoint enforces auth & allows safe retry of del_perm_1
    const unauthAdmin = await callRoute(
      adminDeliveriesGetHandler,
      new Request('http://localhost:3000/api/admin/whatsapp-deliveries'),
    );
    expect(unauthAdmin.status).toBe(401);

    const retryRes = await callRoute(
      adminDeliveriesPostHandler,
      new Request('http://localhost:3000/api/admin/whatsapp-deliveries', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${TEST_ADMIN_SECRET}`,
        },
        body: JSON.stringify({ deliveryId: 'del_perm_1' }),
      }),
    );
    expect(retryRes.status).toBe(200);
    expect(store.deliveries[1].status).toBe('QUEUED');
    expect(store.deliveries[1].manualRetryCount).toBe(1);

    // Unauthenticated customer status request returns authenticated: false cleanly
    const unauthCustomerStatus = await callRoute(
      subscriptionStatusHandler,
      new Request('http://localhost:3000/api/whatsapp/subscription-status'),
    );
    expect(unauthCustomerStatus.status).toBe(200);
    expect(await unauthCustomerStatus.json()).toEqual({ authenticated: false, subscription: null });
  });
});
