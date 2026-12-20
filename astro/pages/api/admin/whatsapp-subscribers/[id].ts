import type { APIRoute } from 'astro';
import { requireAdminApi } from '@/lib/admin/session';
import { getSubscriberDetail } from '@/lib/whatsapp/admin-center';

export const prerender = false;

export const GET: APIRoute = async ({ request, params }) => {
  const denied = await requireAdminApi(request);
  if (denied) return denied;

  const membershipId = params.id?.trim();
  if (!membershipId) {
    return Response.json({ success: false, error: 'Subscriber ID is required.' }, { status: 400 });
  }

  try {
    const detail = await getSubscriberDetail(membershipId);
    if (!detail) {
      return Response.json(
        { success: false, error: 'Subscriber was not found.' },
        { status: 404, headers: { 'Cache-Control': 'no-store' } },
      );
    }

    return Response.json(
      { success: true, ...detail },
      { headers: { 'Cache-Control': 'no-store' } },
    );
  } catch (error: any) {
    console.error('[Admin whatsapp-subscriber detail GET] Failed to load subscriber.', error?.message || 'unknown error');
    return Response.json(
      { success: false, error: 'Could not load subscriber timeline.' },
      { status: 500, headers: { 'Cache-Control': 'no-store' } },
    );
  }
};
