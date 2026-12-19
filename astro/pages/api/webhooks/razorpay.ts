import type { APIRoute } from 'astro';
import { processRazorpayWebhookRequest } from '@/lib/razorpay-webhook';

export const prerender = false;

export const POST: APIRoute = async ({ request }) => {
  return processRazorpayWebhookRequest(request);
};
