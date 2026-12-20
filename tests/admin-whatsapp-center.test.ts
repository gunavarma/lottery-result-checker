import { describe, it, expect, beforeEach, afterEach, vi } from 'vitest';
import crypto from 'node:crypto';
import { prisma } from '@/lib/prisma';
import { createSessionToken, ADMIN_SESSION_COOKIE } from '@/lib/admin/session';
import { encryptWhatsAppPhone, hashWhatsAppPhone } from '@/lib/whatsapp/phone-privacy';
import { maskWhatsAppPhone } from '@/lib/whatsapp/membership';
import { GET as subscribersGetHandler } from '@/astro/pages/api/admin/whatsapp-subscribers';
import { GET as subscriberDetailGetHandler } from '@/astro/pages/api/admin/whatsapp-subscribers/[id]';
import { POST as revealPhonePostHandler } from '@/astro/pages/api/admin/whatsapp-subscribers/[id]/reveal-phone';
import { GET as manualSendGetHandler, POST as manualSendPostHandler } from '@/astro/pages/api/admin/whatsapp-send';
import { GET as deliveriesGetHandler, POST as deliveriesPostHandler } from '@/astro/pages/api/admin/whatsapp-deliveries';
import { POST as razorpayWebhookHandler } from '@/astro/pages/api/webhooks/razorpay';
import { callRoute } from './helpers/astro-route';

const TEST_DATA_KEY = Buffer.alloc(32, 9).toString('base64');
const TEST_ADMIN_SECRET = 'admin_secret_1234567890abcdef';
const TEST_ADMIN_PASSWORD = 'super-strong-admin-password-1234';
const TEST_RAZORPAY_WEBHOOK_SECRET = 'whsec_test_1234567890abcdef';

type Store = {
  memberships: Array<Record<string, any>>;
  payments: Array<Record<string, any>>;
  webhookEvents: Array<Record<string, any>>;
  whatsappSubs: Array<Record<string, any>>;
  deliveries: Array<Record<string, any>>;
  draws: Array<Record<string, any>>;
  watchlist: Array<Record<string, any>>;
  consentEvents: Array<Record<string, any>>;
  adminAudits: Array<Record<string, any>>;
  webhookHealth: Array<Record<string, any>>;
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

function installMockPrisma(store: Store) {
  let seq = 1;
  const nextId = (prefix: string) => `${prefix}_${seq++}`;
  const txClient: any = {};

  const membershipModel = {
    findUnique: vi.fn(async ({ where }: any) => {
      const found = store.memberships.find((m) =>
        (where.id && m.id === where.id) ||
        (where.razorpaySubscriptionId && m.razorpaySubscriptionId === where.razorpaySubscriptionId),
      );
      return found ? { ...found } : null;
    }),
    findFirst: vi.fn(async ({ where }: any) => {
      const found = store.memberships.find((m) => matchesWhere(m, where));
      return found ? { ...found } : null;
    }),
    findMany: vi.fn(async ({ where }: any) => {
      return store.memberships
        .filter((m) => matchesWhere(m, where))
        .map((m) => ({
          ...m,
          resultDeliveries: store.deliveries
            .filter((d) => d.membershipId === m.id)
            .sort((a, b) => b.createdAt.getTime() - a.createdAt.getTime())
            .map((d) => ({
              ...d,
              draw: store.draws.find((dr) => dr.id === d.drawId),
            })),
        }));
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
    findMany: vi.fn(async ({ where }: any) => {
      return store.payments.filter((p) => matchesWhere(p, where)).map((p) => ({ ...p }));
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
        const err: any = new Error('Unique');
        err.code = 'P2002';
        throw err;
      }
      const row = { id: nextId('wh'), createdAt: new Date(), ...data };
      store.webhookEvents.push(row);
      return { ...row };
    }),
    update: vi.fn(async ({ where, data }: any) => {
      const idx = store.webhookEvents.findIndex((ev) => ev.eventId === where.eventId);
      store.webhookEvents[idx] = applyUpdateData(store.webhookEvents[idx], data);
      return { ...store.webhookEvents[idx] };
    }),
    findMany: vi.fn(async ({ where }: any = {}) => {
      return store.webhookEvents.filter((ev) => matchesWhere(ev, where)).map((ev) => ({ ...ev }));
    }),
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
  };

  const deliveryModel = {
    create: vi.fn(async ({ data }: any) => {
      const row = {
        id: nextId('del'),
        status: 'QUEUED',
        triggerType: 'AUTO',
        parentDeliveryId: null,
        initiatedBy: null,
        initiationReason: null,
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
        ...data,
      };
      store.deliveries.push(row);
      return { ...row };
    }),
    createMany: vi.fn(async ({ data, skipDuplicates }: any) => {
      let count = 0;
      for (const item of data) {
        const dup = store.deliveries.some(
          (d) => d.drawId === item.drawId && d.membershipId === item.membershipId && !d.parentDeliveryId && !item.parentDeliveryId,
        );
        if (dup) {
          if (skipDuplicates) continue;
          const err: any = new Error('Duplicate');
          err.code = 'P2002';
          throw err;
        }
        await deliveryModel.create({ data: item });
        count += 1;
      }
      return { count };
    }),
    findMany: vi.fn(async ({ where }: any = {}) => {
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
    count: vi.fn(async ({ where }: any = {}) => {
      return store.deliveries.filter((d) => matchesWhere(d, where)).length;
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
    findMany: vi.fn(async ({ where }: any = {}) => {
      return store.draws.filter((d) => matchesWhere(d, where)).map((d) => ({ ...d }));
    }),
  };

  const watchlistModel = {
    findMany: vi.fn(async ({ where }: any) => store.watchlist.filter((w) => matchesWhere(w, where))),
  };

  const consentEventModel = {
    create: vi.fn(async ({ data }: any) => {
      const row = { id: nextId('ce'), createdAt: new Date(), ...data };
      store.consentEvents.push(row);
      return { ...row };
    }),
    findMany: vi.fn(async ({ where }: any) => {
      return store.consentEvents.filter((c) => matchesWhere(c, where)).map((c) => ({ ...c }));
    }),
  };

  const auditModel = {
    create: vi.fn(async ({ data }: any) => {
      const row = { id: nextId('aud'), createdAt: new Date(), ...data };
      store.adminAudits.push(row);
      return { ...row };
    }),
    findMany: vi.fn(async ({ where }: any = {}) => {
      return store.adminAudits.filter((a) => matchesWhere(a, where)).map((a) => ({ ...a }));
    }),
  };

  const webhookHealthModel = {
    upsert: vi.fn(async ({ where, update, create }: any) => {
      const idx = store.webhookHealth.findIndex((h) => h.provider === where.provider);
      if (idx >= 0) {
        store.webhookHealth[idx] = applyUpdateData(store.webhookHealth[idx], update);
        return { ...store.webhookHealth[idx] };
      }
      const row = { id: nextId('whh'), updatedAt: new Date(), ...create };
      store.webhookHealth.push(row);
      return { ...row };
    }),
    findMany: vi.fn(async () => store.webhookHealth.map((h) => ({ ...h }))),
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
  Object.defineProperty(prisma, 'whatsappConsentEvent', { value: consentEventModel, configurable: true });
  Object.defineProperty(prisma, 'whatsappAdminActionAudit', { value: auditModel, configurable: true });
  Object.defineProperty(prisma, 'webhookHealth', { value: webhookHealthModel, configurable: true });
}

describe('Admin WhatsApp Subscriber & Delivery Center', () => {
  let store: Store;

  beforeEach(async () => {
    store = {
      memberships: [],
      payments: [],
      webhookEvents: [],
      whatsappSubs: [],
      deliveries: [],
      draws: [],
      watchlist: [],
      consentEvents: [],
      adminAudits: [],
      webhookHealth: [],
    };
    installMockPrisma(store);

    vi.stubEnv('NODE_ENV', 'test');
    vi.stubEnv('WHATSAPP_DATA_ENCRYPTION_KEY', TEST_DATA_KEY);
    vi.stubEnv('WHATSAPP_ACCESS_TOKEN', 'EAA_test_token_do_not_send_live');
    vi.stubEnv('WHATSAPP_PHONE_NUMBER_ID', '100200300400');
    vi.stubEnv('RAZORPAY_USE_TEST_MODE', 'true');
    vi.stubEnv('RAZORPAY_TEST_WEBHOOK_SECRET', TEST_RAZORPAY_WEBHOOK_SECRET);
    vi.stubEnv('ADMIN_SECRET', TEST_ADMIN_SECRET);
    vi.stubEnv('ADMIN_PASSWORD', TEST_ADMIN_PASSWORD);

    const future = new Date(Date.now() + 20 * 86400_000);
    const past = new Date(Date.now() - 86400_000);

    const phone1 = '+919876541223';
    const phone2 = '+919876509999';
    const phone3 = '+919876507777';

    store.memberships.push(
      {
        id: 'mem_active',
        phoneHash: await hashWhatsAppPhone(phone1, TEST_DATA_KEY),
        phoneEncrypted: await encryptWhatsAppPhone(phone1, TEST_DATA_KEY),
        customerName: null,
        customerEmail: null,
        razorpayCustomerId: null,
        planCode: 'new_year',
        planId: 'plan_test_ny',
        razorpaySubscriptionId: 'sub_active_1223',
        status: 'ACTIVE',
        latestPaymentId: 'pay_act_1',
        lastPaymentStatus: 'captured',
        currentPeriodStart: new Date(Date.now() - 5 * 86400_000),
        currentPeriodEnd: future,
        nextBillingAt: future,
        whatsappOptedIn: true,
        consentedAt: new Date(Date.now() - 6 * 86400_000),
        whatsappOptedOutAt: null,
        accessRevokedReason: null,
        lastWebhookAt: new Date(),
        lastEventAt: new Date(),
        lastEventType: 'subscription.activated',
        createdAt: new Date(Date.now() - 6 * 86400_000),
        updatedAt: new Date(),
      },
      {
        id: 'mem_opted_out',
        phoneHash: await hashWhatsAppPhone(phone2, TEST_DATA_KEY),
        phoneEncrypted: await encryptWhatsAppPhone(phone2, TEST_DATA_KEY),
        customerName: 'Asha Nair',
        customerEmail: 'asha@example.com',
        razorpayCustomerId: 'cust_asha',
        planCode: 'standard',
        planId: 'plan_test_std',
        razorpaySubscriptionId: 'sub_optout_9999',
        status: 'ACTIVE',
        latestPaymentId: 'pay_opt_1',
        lastPaymentStatus: 'captured',
        currentPeriodStart: new Date(Date.now() - 5 * 86400_000),
        currentPeriodEnd: future,
        nextBillingAt: future,
        whatsappOptedIn: false,
        consentedAt: new Date(Date.now() - 6 * 86400_000),
        whatsappOptedOutAt: new Date(Date.now() - 3600_000),
        accessRevokedReason: null,
        lastWebhookAt: new Date(),
        lastEventAt: new Date(),
        lastEventType: 'subscription.activated',
        createdAt: new Date(Date.now() - 6 * 86400_000),
        updatedAt: new Date(),
      },
      {
        id: 'mem_expired',
        phoneHash: await hashWhatsAppPhone(phone3, TEST_DATA_KEY),
        phoneEncrypted: await encryptWhatsAppPhone(phone3, TEST_DATA_KEY),
        customerName: null,
        customerEmail: null,
        razorpayCustomerId: null,
        planCode: 'annual',
        planId: 'plan_test_ann',
        razorpaySubscriptionId: 'sub_expired_7777',
        status: 'ACTIVE',
        latestPaymentId: 'pay_exp_1',
        lastPaymentStatus: 'captured',
        currentPeriodStart: new Date(Date.now() - 30 * 86400_000),
        currentPeriodEnd: past,
        nextBillingAt: null,
        whatsappOptedIn: true,
        consentedAt: new Date(Date.now() - 31 * 86400_000),
        whatsappOptedOutAt: null,
        accessRevokedReason: null,
        lastWebhookAt: new Date(),
        lastEventAt: new Date(),
        lastEventType: 'subscription.activated',
        createdAt: new Date(Date.now() - 31 * 86400_000),
        updatedAt: new Date(),
      },
    );

    store.draws.push({
      id: 'draw_official_today',
      status: 'PUBLISHED',
      drawNumber: 'SS-550',
      drawDate: new Date('2026-12-20T00:00:00Z'),
      verificationLevel: 'OFFICIAL',
      sourceDocumentUrl: 'https://www.lotteryagent.kerala.gov.in/results/ss-550.pdf',
      lotteryId: 'lot_ss',
      lottery: { name: 'Sthree Sakthi' },
      prizes: [],
    });
  });

  afterEach(() => {
    vi.unstubAllEnvs();
    vi.restoreAllMocks();
  });

  it('masks WhatsApp numbers cleanly and rejects unauthorized or cross-site admin requests', async () => {
    expect(maskWhatsAppPhone('+919876541223')).toBe('+91 ****** 1223');

    const unauthDir = await callRoute(
      subscribersGetHandler,
      new Request('http://localhost:3000/api/admin/whatsapp-subscribers'),
    );
    expect(unauthDir.status).toBe(401);

    const unauthDetail = await callRoute(
      subscriberDetailGetHandler,
      new Request('http://localhost:3000/api/admin/whatsapp-subscribers/mem_active'),
      { id: 'mem_active' },
    );
    expect(unauthDetail.status).toBe(401);

    const unauthSend = await callRoute(
      manualSendPostHandler,
      new Request('http://localhost:3000/api/admin/whatsapp-send', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ mode: 'ALL_ELIGIBLE', drawId: 'draw_official_today', confirm: true }),
      }),
    );
    expect(unauthSend.status).toBe(401);

    // Cross-site cookie mutation rejected with 403
    const sessionToken = createSessionToken();
    const csrfReveal = await callRoute(
      revealPhonePostHandler,
      new Request('http://localhost:3000/api/admin/whatsapp-subscribers/mem_active/reveal-phone', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          origin: 'https://evil.example',
          cookie: `${ADMIN_SESSION_COOKIE}=${encodeURIComponent(sessionToken)}`,
        },
        body: JSON.stringify({ confirm: true }),
      }),
      { id: 'mem_active' },
    );
    expect(csrfReveal.status).toBe(403);
  });

  it('queries searchable, filterable subscriber directory without leaking plaintext phone numbers', async () => {
    // Search by last 4 digits of masked number
    const res = await callRoute(
      subscribersGetHandler,
      new Request('http://localhost:3000/api/admin/whatsapp-subscribers?q=1223', {
        headers: { Authorization: `Bearer ${TEST_ADMIN_SECRET}` },
      }),
    );
    expect(res.status).toBe(200);
    const json = await res.json();
    expect(json.total).toBe(1);
    expect(json.subscribers[0].maskedPhone).toBe('+91 ****** 1223');
    expect(json.subscribers[0].customerName).toBeNull();
    expect(json.subscribers[0].customerEmail).toBeNull();
    expect(json.subscribers[0].eligible).toBe(true);
    expect(JSON.stringify(json)).not.toContain('9876541223');

    // Search by email & filter ineligible
    const ineligRes = await callRoute(
      subscribersGetHandler,
      new Request('http://localhost:3000/api/admin/whatsapp-subscribers?q=asha@example.com&eligibility=INELIGIBLE', {
        headers: { Authorization: `Bearer ${TEST_ADMIN_SECRET}` },
      }),
    );
    const ineligJson = await ineligRes.json();
    expect(ineligJson.total).toBe(1);
    expect(ineligJson.subscribers[0].id).toBe('mem_opted_out');
    expect(ineligJson.subscribers[0].ineligibleReason).toBe('WHATSAPP_OPTED_OUT');
  });

  it('requires confirmation to reveal encrypted phone numbers and audits without storing PII', async () => {
    const missingConfirm = await callRoute(
      revealPhonePostHandler,
      new Request('http://localhost:3000/api/admin/whatsapp-subscribers/mem_active/reveal-phone', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${TEST_ADMIN_SECRET}`,
        },
        body: JSON.stringify({ confirm: false }),
      }),
      { id: 'mem_active' },
    );
    expect(missingConfirm.status).toBe(400);

    const revealRes = await callRoute(
      revealPhonePostHandler,
      new Request('http://localhost:3000/api/admin/whatsapp-subscribers/mem_active/reveal-phone', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${TEST_ADMIN_SECRET}`,
        },
        body: JSON.stringify({ confirm: true, reason: 'Ticket support check' }),
      }),
      { id: 'mem_active' },
    );
    expect(revealRes.status).toBe(200);
    const revealed = await revealRes.json();
    expect(revealed.phone).toBe('+919876541223');
    expect(store.adminAudits).toHaveLength(1);
    expect(store.adminAudits[0].actionType).toBe('REVEAL_PHONE');
    expect(JSON.stringify(store.adminAudits[0])).not.toContain('9876541223');
  });

  it('populates verified Razorpay customer email and nextBillingAt only from webhook data', async () => {
    const t0 = Math.floor(Date.now() / 1000);
    const body = JSON.stringify({
      event: 'subscription.charged',
      created_at: t0 + 100,
      payload: {
        subscription: {
          entity: {
            id: 'sub_active_1223',
            status: 'active',
            customer_id: 'cust_rzp_1223',
            current_start: t0,
            current_end: t0 + 30 * 86400,
            charge_at: t0 + 30 * 86400,
          },
        },
        payment: {
          entity: {
            id: 'pay_verified_email',
            subscription_id: 'sub_active_1223',
            status: 'captured',
            email: 'buyer@keraladraws.example',
            amount: 5000,
          },
        },
      },
    });
    const sig = crypto.createHmac('sha256', TEST_RAZORPAY_WEBHOOK_SECRET).update(body).digest('hex');

    const whRes = await callRoute(
      razorpayWebhookHandler,
      new Request('http://localhost:3000/api/webhooks/razorpay', {
        method: 'POST',
        headers: { 'x-razorpay-signature': sig, 'x-razorpay-event-id': 'evt_verified_cust_1' },
        body,
      }),
    );
    expect(whRes.status).toBe(200);
    expect(store.memberships[0].customerEmail).toBe('buyer@keraladraws.example');
    expect(store.memberships[0].customerName).toBeNull();
    expect(store.memberships[0].nextBillingAt).toBeInstanceOf(Date);
  });

  it('shows subscriber timeline with clear skipped reasons and enforces safe manual send + duplicate protection + exceptional resend', async () => {
    // Seed a skipped delivery on mem_opted_out so timeline includes skip explanation
    store.deliveries.push({
      id: 'del_skipped_optout',
      drawId: 'draw_official_today',
      membershipId: 'mem_opted_out',
      status: 'SKIPPED',
      triggerType: 'AUTO',
      parentDeliveryId: null,
      attemptCount: 1,
      manualRetryCount: 0,
      nextAttemptAt: new Date(),
      errorCode: 'WHATSAPP_OPTED_OUT',
      errorMessage: 'Membership is inactive, expired, or opted out.',
      createdAt: new Date(),
      updatedAt: new Date(),
    });

    const detailRes = await callRoute(
      subscriberDetailGetHandler,
      new Request('http://localhost:3000/api/admin/whatsapp-subscribers/mem_opted_out', {
        headers: { Authorization: `Bearer ${TEST_ADMIN_SECRET}` },
      }),
      { id: 'mem_opted_out' },
    );
    expect(detailRes.status).toBe(200);
    const detailJson = await detailRes.json();
    expect(detailJson.deliveries[0].skipExplanation).toContain('opted out');
    expect(detailJson.timeline.length).toBeGreaterThanOrEqual(2);

    // Pre-flight check summarizes 1 eligible (mem_active) and 2 skipped (mem_opted_out, mem_expired)
    const preflightRes = await callRoute(
      manualSendGetHandler,
      new Request('http://localhost:3000/api/admin/whatsapp-send?drawId=draw_official_today', {
        headers: { Authorization: `Bearer ${TEST_ADMIN_SECRET}` },
      }),
    );
    expect(preflightRes.status).toBe(200);
    const preflightJson = await preflightRes.json();
    expect(preflightJson.preflight.eligibleToSendCount).toBe(1);
    expect(preflightJson.preflight.skippedCount).toBe(2);
    expect(preflightJson.preview.templateName).toBe('kerala_draw_result_pdf');

    // Manual send to ineligible subscriber must be rejected with 409
    const rejectIneligible = await callRoute(
      manualSendPostHandler,
      new Request('http://localhost:3000/api/admin/whatsapp-send', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${TEST_ADMIN_SECRET}` },
        body: JSON.stringify({
          mode: 'SINGLE_SUBSCRIBER',
          drawId: 'draw_official_today',
          membershipId: 'mem_expired',
          confirm: true,
        }),
      }),
    );
    expect(rejectIneligible.status).toBe(409);

    // Manual bulk send dispatches ONLY to mem_active (mocking Meta Graph response)
    const fetchSpy = vi.spyOn(globalThis, 'fetch').mockResolvedValue(
      new Response(JSON.stringify({ messages: [{ id: 'wamid.accepted.001' }] }), { status: 200 }),
    );
    const bulkRes = await callRoute(
      manualSendPostHandler,
      new Request('http://localhost:3000/api/admin/whatsapp-send', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${TEST_ADMIN_SECRET}` },
        body: JSON.stringify({
          mode: 'ALL_ELIGIBLE',
          drawId: 'draw_official_today',
          confirm: true,
          reason: 'Operator verified dispatch',
        }),
      }),
    );
    expect(bulkRes.status).toBe(200);
    const bulkJson = await bulkRes.json();
    expect(bulkJson.eligibleCount).toBe(1);
    expect(bulkJson.dispatchResult.sent).toBe(1);
    expect(fetchSpy).toHaveBeenCalledTimes(1);

    const acceptedDelivery = store.deliveries.find((d) => d.membershipId === 'mem_active')!;
    expect(acceptedDelivery.providerMessageId).toBe('wamid.accepted.001');

    // Normal single send or safe retry on Meta-accepted message MUST be blocked (409)
    const dupSingle = await callRoute(
      manualSendPostHandler,
      new Request('http://localhost:3000/api/admin/whatsapp-send', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${TEST_ADMIN_SECRET}` },
        body: JSON.stringify({
          mode: 'SINGLE_SUBSCRIBER',
          drawId: 'draw_official_today',
          membershipId: 'mem_active',
          confirm: true,
        }),
      }),
    );
    expect(dupSingle.status).toBe(409);

    const normalRetry = await callRoute(
      deliveriesPostHandler,
      new Request('http://localhost:3000/api/admin/whatsapp-deliveries', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${TEST_ADMIN_SECRET}` },
        body: JSON.stringify({ deliveryId: acceptedDelivery.id }),
      }),
    );
    expect(normalRetry.status).toBe(409);

    // Exceptional resend requires duplicate warning + resend confirm + reason, preserves original row, creates linked resend
    const resendRes = await callRoute(
      manualSendPostHandler,
      new Request('http://localhost:3000/api/admin/whatsapp-send', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${TEST_ADMIN_SECRET}` },
        body: JSON.stringify({
          mode: 'EXCEPTIONAL_RESEND',
          deliveryId: acceptedDelivery.id,
          confirmDuplicateWarning: true,
          confirmResend: true,
          reason: 'Customer requested PDF resend after device reset',
        }),
      }),
    );
    expect(resendRes.status).toBe(200);
    const resendJson = await resendRes.json();
    expect(resendJson.parentDeliveryId).toBe(acceptedDelivery.id);
    const childRow = store.deliveries.find((d) => d.id === resendJson.resendDeliveryId)!;
    expect(childRow.parentDeliveryId).toBe(acceptedDelivery.id);
    expect(childRow.triggerType).toBe('EXCEPTIONAL_RESEND');
    expect(store.deliveries.find((d) => d.id === acceptedDelivery.id)?.providerMessageId).toBe('wamid.accepted.001');
  });

  it('keeps monthly quota null unless configured and enforces ADMIN_WHATSAPP_TEST_NUMBER for admin test sends', async () => {
    const healthResUnset = await callRoute(
      deliveriesGetHandler,
      new Request('http://localhost:3000/api/admin/whatsapp-deliveries', {
        headers: { Authorization: `Bearer ${TEST_ADMIN_SECRET}` },
      }),
    );
    const healthUnsetJson = await healthResUnset.json();
    expect(healthUnsetJson.monthlyUsage.quota).toBeNull();
    expect(healthUnsetJson.health.adminTestConfigured).toBe(false);

    const testBlocked = await callRoute(
      manualSendPostHandler,
      new Request('http://localhost:3000/api/admin/whatsapp-send', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${TEST_ADMIN_SECRET}` },
        body: JSON.stringify({ mode: 'ADMIN_TEST', drawId: 'draw_official_today', confirm: true }),
      }),
    );
    expect(testBlocked.status).toBe(503);

    vi.stubEnv('WHATSAPP_MONTHLY_MESSAGE_QUOTA', '500');
    vi.stubEnv('ADMIN_WHATSAPP_TEST_NUMBER', '+91 98765 11111');
    vi.spyOn(globalThis, 'fetch').mockResolvedValueOnce(
      new Response(JSON.stringify({ messages: [{ id: 'wamid.admin.test' }] }), { status: 200 }),
    );

    const healthSetRes = await callRoute(
      deliveriesGetHandler,
      new Request('http://localhost:3000/api/admin/whatsapp-deliveries', {
        headers: { Authorization: `Bearer ${TEST_ADMIN_SECRET}` },
      }),
    );
    const healthSetJson = await healthSetRes.json();
    expect(healthSetJson.monthlyUsage.quota).toBe(500);
    expect(healthSetJson.health.adminTestConfigured).toBe(true);

    const testOk = await callRoute(
      manualSendPostHandler,
      new Request('http://localhost:3000/api/admin/whatsapp-send', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${TEST_ADMIN_SECRET}` },
        body: JSON.stringify({ mode: 'ADMIN_TEST', drawId: 'draw_official_today', confirm: true }),
      }),
    );
    expect(testOk.status).toBe(200);
    const testOkJson = await testOk.json();
    expect(testOkJson.providerMessageId).toBe('wamid.admin.test');
    expect(testOkJson.maskedRecipient).toBe('+91 ****** 1111');
  });
});
