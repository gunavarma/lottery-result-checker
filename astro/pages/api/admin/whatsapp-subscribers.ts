import type { APIRoute } from 'astro';
import { requireAdminApi } from '@/lib/admin/session';
import { querySubscriberDirectory } from '@/lib/whatsapp/admin-center';

export const prerender = false;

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
