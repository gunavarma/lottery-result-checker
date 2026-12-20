import type { APIRoute } from 'astro';
import { verifySubscriptionSignature } from '@/lib/razorpay';
import { prisma } from '@/lib/prisma';
import { buildCustomerMembershipSummary } from '@/lib/whatsapp/membership';
import { buildMembershipSessionSetCookieHeader } from '@/lib/whatsapp/membership-session';

export const prerender = false;

export const POST: APIRoute = async ({ request }) => {
  const origin = request.headers.get('origin');
  if (origin) {
    try {
      if (new URL(origin).host !== new URL(request.url).host) {
        return Response.json({ success: false, error: 'Request origin was not accepted.' }, { status: 403 });
      }
    } catch {
      return Response.json({ success: false, error: 'Request origin was not accepted.' }, { status: 403 });
    }
  }

  const body = await request.json().catch(() => null);
  const paymentId = typeof body?.razorpay_payment_id === 'string' ? body.razorpay_payment_id.trim() : '';
  const subscriptionId = typeof body?.razorpay_subscription_id === 'string' ? body.razorpay_subscription_id.trim() : '';
  const signature = typeof body?.razorpay_signature === 'string' ? body.razorpay_signature.trim() : '';
  if (!paymentId || !subscriptionId || !signature) {
    return Response.json({ success: false, error: 'Missing subscription verification details.' }, { status: 400 });
  }

  const membership = await prisma.razorpayMembership.findUnique({ where: { razorpaySubscriptionId: subscriptionId } });
  if (!membership || !membership.razorpaySubscriptionId) return Response.json({ success: false, error: 'Membership record was not found.' }, { status: 404 });
  const verifiedSubscriptionId = membership.razorpaySubscriptionId;

  if (!verifySubscriptionSignature({ payment_id: paymentId, subscription_id: verifiedSubscriptionId, signature })) {
    return Response.json({ success: false, error: 'Payment authorization could not be verified.' }, { status: 400 });
  }

  // Client checkout verification never activates paid delivery access on its own.
  // Only advance CREATED -> AUTHENTICATED; preserve ACTIVE or any later webhook state.
  await prisma.$transaction(async (tx) => {
    await tx.razorpayMembership.updateMany({
      where: {
        id: membership.id,
        status: 'CREATED',
      },
      data: {
        status: 'AUTHENTICATED',
        latestPaymentId: paymentId,
      },
    });

    await tx.razorpayMembershipPayment.upsert({
      where: { razorpayPaymentId: paymentId },
      update: {},
      create: {
        membershipId: membership.id,
        razorpayPaymentId: paymentId,
        razorpaySubscriptionId: verifiedSubscriptionId,
        status: 'AUTHORIZED',
      },
    });
  });

  const refreshed = await prisma.razorpayMembership.findUnique({
    where: { id: membership.id },
  });
  const whatsappSub = await prisma.whatsappSubscription.findUnique({
    where: { phoneHash: membership.phoneHash },
    select: { status: true, consentedAt: true, optedOutAt: true },
  });

  const summary = refreshed
    ? buildCustomerMembershipSummary({ ...refreshed, lastDelivery: null }, whatsappSub)
    : null;

  const headers = new Headers({ 'Cache-Control': 'no-store' });
  const sessionCookie = buildMembershipSessionSetCookieHeader(membership.id, request);
  if (sessionCookie) headers.set('Set-Cookie', sessionCookie);

  return Response.json({
    success: true,
    status: refreshed?.status || membership.status,
    subscription: summary,
    message:
      refreshed?.status === 'ACTIVE'
        ? 'Your subscription is active.'
        : 'Your recurring payment authorization was received. WhatsApp alerts activate once Razorpay confirms the payment.',
  }, { headers });
};
