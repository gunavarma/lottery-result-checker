import { prisma } from '@/lib/prisma';

export type WebhookProvider = 'RAZORPAY' | 'META_WHATSAPP';

export async function recordWebhookHealth(
  provider: WebhookProvider,
  input: { success: boolean; eventType?: string | null; errorMessage?: string | null },
): Promise<void> {
  const now = new Date();
  try {
    await prisma.webhookHealth.upsert({
      where: { provider },
      update: {
        lastReceivedAt: now,
        ...(input.success
          ? {
              lastSuccessAt: now,
              lastEventType: input.eventType || undefined,
              lastErrorMessage: null,
            }
          : {
              lastErrorAt: now,
              lastEventType: input.eventType || undefined,
              lastErrorMessage: input.errorMessage ? input.errorMessage.slice(0, 240) : 'Webhook processing failed',
            }),
      },
      create: {
        provider,
        lastReceivedAt: now,
        lastSuccessAt: input.success ? now : null,
        lastEventType: input.eventType || null,
        lastErrorAt: input.success ? null : now,
        lastErrorMessage: input.success ? null : (input.errorMessage?.slice(0, 240) || 'Webhook processing failed'),
      },
    });
  } catch {
    // Telemetry updates must never fail webhook responses or break mocked tests.
  }
}
