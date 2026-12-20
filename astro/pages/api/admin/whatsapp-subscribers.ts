import type { APIRoute } from 'astro';
import { z } from 'zod';
import {
  getAdminActorLabel,
  isAdminSessionAsync,
  isSameOriginRequest,
  requireAdminApi,
} from '@/lib/admin/session';
import { createManualSubscriber, querySubscriberDirectory } from '@/lib/whatsapp/admin-center';

export const prerender = false;

const CreateManualSubscriberSchema = z.object({
  phone: z.string().trim().min(8).max(24),
  name: z.string().trim().max(120).optional().or(z.literal('')),
  email: z.string().trim().email('Enter a valid email address.').max(254).optional().or(z.literal('')),
  startDate: z.string().trim().min(1),
  paidThroughDate: z.string().trim().min(1),
  adminNote: z.string().trim().max(500).optional().or(z.literal('')),
  explicitConsent: z.literal(true, {
    message: 'Confirm that the customer explicitly agreed to receive WhatsApp result messages.',
  }),
});

export const GET: APIRoute = async ({ request }) => {
  const denied = await requireAdminApi(request);
  if (denied) return denied;

  try {
    const url = new URL(request.url);
    const result = await querySubscriberDirectory({
      q: url.searchParams.get('q'),
      status: url.searchParams.get('status'),
      eligibility: url.searchParams.get('eligibility'),
      messageStatus: url.searchParams.get('messageStatus'),
      page: Number(url.searchParams.get('page') || 1),
      limit: Number(url.searchParams.get('limit') || 25),
    });

    return Response.json(
      { success: true, ...result },
      { headers: { 'Cache-Control': 'no-store' } },
    );
  } catch (error: any) {
    console.error('[Admin whatsapp-subscribers GET] Failed to query directory.', error?.message || 'unknown error');
    return Response.json(
      { success: false, error: 'Could not load subscriber directory.' },
      { status: 500, headers: { 'Cache-Control': 'no-store' } },
    );
  }
};

export const POST: APIRoute = async ({ request }) => {
  const denied = await requireAdminApi(request);
  if (denied) return denied;

  if ((await isAdminSessionAsync(request)) && !isSameOriginRequest(request)) {
    return Response.json(
      { success: false, error: 'Cross-origin requests are not permitted.' },
      { status: 403, headers: { 'Cache-Control': 'no-store' } },
    );
  }

  const parsed = CreateManualSubscriberSchema.safeParse(await request.json().catch(() => null));
  if (!parsed.success) {
    const firstIssue = parsed.error.issues[0]?.message || 'Please check all required fields.';
    return Response.json(
      { success: false, error: firstIssue },
      { status: 400, headers: { 'Cache-Control': 'no-store' } },
    );
  }

  try {
    const outcome = await createManualSubscriber({
      phone: parsed.data.phone,
      name: parsed.data.name || null,
      email: parsed.data.email || null,
      startDate: parsed.data.startDate,
      paidThroughDate: parsed.data.paidThroughDate,
      adminNote: parsed.data.adminNote || null,
      explicitConsent: parsed.data.explicitConsent,
      initiatedBy: getAdminActorLabel(request),
    });

    if (!outcome.ok) {
      return Response.json(
        {
          success: false,
          error: outcome.error,
          existingMembershipId: 'existingMembershipId' in outcome ? outcome.existingMembershipId : undefined,
        },
        { status: outcome.status, headers: { 'Cache-Control': 'no-store' } },
      );
    }

    return Response.json(
      { success: true, subscriber: outcome.subscriber },
      { status: 201, headers: { 'Cache-Control': 'no-store' } },
    );
  } catch (error: any) {
    console.error('[Admin whatsapp-subscribers POST] Failed to create manual subscriber.', error?.message || 'unknown error');
    return Response.json(
      { success: false, error: 'Could not add subscriber.' },
      { status: 500, headers: { 'Cache-Control': 'no-store' } },
    );
  }
};
