import type { APIRoute } from 'astro';
import { getServerEnv } from '@/lib/server-env';
import {
  dispatchQueuedWhatsappResultTemplates,
  whatsappResultSenderConfigured,
} from '@/lib/whatsapp/result-template';
import { extractPresentedToken, requirePrivileged, timingSafeEqualStr } from '@/lib/security/auth';

export const prerender = false;

export const GET: APIRoute = async ({ request }) => {
  const whatsappCronSecret = getServerEnv('WHATSAPP_CRON_SECRET');
  const presentedToken = extractPresentedToken(request);
  const whatsappCronAuthorized = Boolean(
    whatsappCronSecret &&
    presentedToken &&
    timingSafeEqualStr(presentedToken, whatsappCronSecret),
  );
  const denied = whatsappCronAuthorized ? null : await requirePrivileged(request, 'cron');
  if (denied) return denied;

  if (!whatsappResultSenderConfigured()) {
    return Response.json({ success: false, error: 'WhatsApp result sender is not configured.' }, { status: 503 });
  }

  const dataKey = getServerEnv('WHATSAPP_DATA_ENCRYPTION_KEY');
  if (!dataKey) return Response.json({ success: false, error: 'WhatsApp data encryption is not configured.' }, { status: 503 });

  try {
    const delivery = await dispatchQueuedWhatsappResultTemplates(dataKey);
    return Response.json({ success: true, delivery, timestamp: new Date().toISOString() }, {
      headers: { 'Cache-Control': 'no-store' },
    });
  } catch (error: any) {
    console.error('[dispatch-whatsapp-results] Delivery batch failed.', error?.message || 'unknown error');
    return Response.json({ success: false, error: 'Could not process WhatsApp result deliveries.' }, { status: 500 });
  }
};
