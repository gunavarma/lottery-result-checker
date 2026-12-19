import type { APIRoute } from 'astro';
import { prisma } from '@/lib/prisma';
import { buildCustomerMembershipSummary } from '@/lib/whatsapp/membership';
import { readMembershipIdFromRequest } from '@/lib/whatsapp/membership-session';

export const prerender = false;

export const GET: APIRoute = async ({ request }) => {
  const membershipId = readMembershipIdFromRequest(request);
  if (!membershipId) {
    return Response.json(
      { authenticated: false, subscription: null },
      { headers: { 'Cache-Control': 'no-store' } },
    );
  }

  try {
    const membership = await prisma.razorpayMembership.findUnique({
      where: { id: membershipId },
      select: {
        id: true,
        phoneHash: true,
        phoneEncrypted: true,
        planCode: true,
        status: true,
        whatsappOptedIn: true,
        consentedAt: true,
        whatsappOptedOutAt: true,
        accessRevokedReason: true,
        currentPeriodStart: true,
        currentPeriodEnd: true,
        resultDeliveries: {
          orderBy: { updatedAt: 'desc' },
          take: 1,
          select: {
            status: true,
            providerStatus: true,
            sentAt: true,
            deliveredAt: true,
            readAt: true,
          },
        },
      },
    });

    if (!membership) {
      return Response.json(
        { authenticated: false, subscription: null },
        { headers: { 'Cache-Control': 'no-store' } },
      );
    }

    const whatsappSub = await prisma.whatsappSubscription.findUnique({
      where: { phoneHash: membership.phoneHash },
      select: { status: true, consentedAt: true, optedOutAt: true },
    });

    const summary = buildCustomerMembershipSummary(
      {
        ...membership,
        lastDelivery: membership.resultDeliveries[0] ?? null,
      },
      whatsappSub,
    );

    return Response.json(
      { authenticated: true, subscription: summary },
      { headers: { 'Cache-Control': 'no-store' } },
    );
  } catch (error: any) {
    console.error('[WhatsApp subscription status] Failed to load status.', error?.message || 'unknown error');
    return Response.json(
      { authenticated: false, subscription: null, error: 'Could not load subscription status.' },
      { status: 500, headers: { 'Cache-Control': 'no-store' } },
    );
  }
};
