import { formatINR } from '@/lib/format';
import { getServerEnv } from '@/lib/server-env';
import { decryptWhatsAppPhone } from '@/lib/whatsapp/phone-privacy';
import { evaluateMembershipEligibility } from '@/lib/whatsapp/membership';
import { prisma } from '@/lib/prisma';

type SendResult = { ok: true; messageId?: string } | {
  ok: false;
  retryable: boolean;
  code: string;
  message: string;
};

export const WHATSAPP_RESULT_TEMPLATE_NAME = 'kerala_draw_result_pdf';
export const WHATSAPP_RESULT_TEMPLATE_LANGUAGE = 'en';
export const WHATSAPP_MAX_DELIVERY_ATTEMPTS = 5;
const BATCH_SIZE = 100;
const CONCURRENCY = 10;

// Meta Graph API error codes that are transient rate-limit or service outages.
const TRANSIENT_META_ERROR_CODES = new Set(['1', '2', '4', '17', '341', '130429', '131016']);
// Meta Graph API error codes that are permanent recipient/auth/template/policy failures.
const PERMANENT_META_ERROR_CODES = new Set([
  '10',
  '190',
  '200',
  '368',
  '131008',
  '131009',
  '131026',
  '131030',
  '131031',
  '131047',
  '131051',
  '132000',
  '132001',
  '132005',
  '132007',
  '132012',
  '132015',
]);

export function whatsappResultSenderConfigured(): boolean {
  return Boolean(
    getServerEnv('WHATSAPP_ACCESS_TOKEN') &&
    getServerEnv('WHATSAPP_PHONE_NUMBER_ID') &&
    getServerEnv('WHATSAPP_DATA_ENCRYPTION_KEY'),
  );
}

function formatDrawDate(value: Date): string {
  return new Intl.DateTimeFormat('en-IN', {
    day: 'numeric',
    month: 'long',
    year: 'numeric',
    timeZone: 'UTC',
  }).format(value);
}

function cleanText(value: string): string {
  let stripped = '';
  for (let i = 0; i < value.length; i += 1) {
    const code = value.charCodeAt(i);
    stripped += code <= 31 || code === 127 ? ' ' : value[i];
  }
  return stripped.replace(/\s+/g, ' ').trim();
}

function sanitizeErrorMessage(value: string): string {
  // Never persist bearer tokens or E.164 phone numbers in operational error columns.
  return cleanText(value)
    .replace(/EAA[A-Za-z0-9_-]{12,}/g, '[redacted-token]')
    .replace(/\+?[1-9]\d{7,14}/g, '[redacted-phone]')
    .slice(0, 300);
}

export function classifyMetaDeliveryError(httpStatus: number, metaErrorCode?: string | number): {
  retryable: boolean;
  code: string;
} {
  const code = String(metaErrorCode || httpStatus);
  if (PERMANENT_META_ERROR_CODES.has(code)) {
    return { retryable: false, code };
  }
  if (TRANSIENT_META_ERROR_CODES.has(code) || httpStatus === 408 || httpStatus === 429 || httpStatus >= 500) {
    return { retryable: true, code };
  }
  return { retryable: false, code };
}

function isRetryableException(error: any): boolean {
  if (!error) return false;
  const msg = String(error?.message || '');
  if (
    msg.includes('Invalid encrypted WhatsApp phone number') ||
    msg.includes('Invalid WhatsApp data encryption key')
  ) {
    return false;
  }
  return (
    error?.name === 'AbortError' ||
    error?.name === 'TimeoutError' ||
    error?.name === 'TypeError' ||
    /network|fetch|timeout|timed out|socket|econnreset|enotfound|temporar/i.test(msg)
  );
}

function ticketCheckText(
  savedTickets: Array<{ ticketNumber: string; series: string | null }>,
  prizes: Array<{
    category: string;
    amount: bigint;
    winningNumbers: Array<{ number: string; displayNumber: string }>;
  }>,
): string {
  const matches: string[] = [];
  for (const ticket of savedTickets) {
    const digits = ticket.ticketNumber.replace(/\D/g, '');
    const series = ticket.series?.replace(/\s+/g, '').toUpperCase() || '';
    const combinedTicket = `${series}${digits}`;
    for (const prize of prizes) {
      const matched = prize.winningNumbers.find((winning) => {
        const winningNumber = winning.number.replace(/\D/g, '');
        const winningDisplay = winning.displayNumber.replace(/[^A-Z0-9]/gi, '').toUpperCase();
        return (
          winningNumber === digits ||
          winningDisplay === combinedTicket ||
          (winningNumber.length === 4 && digits.endsWith(winningNumber))
        );
      });
      if (matched) {
        const ticketLabel = `${series ? `${series} ` : ''}${digits}`;
        matches.push(`Ticket ${ticketLabel} won ${formatINR(prize.amount)} (${cleanText(prize.category)})`);
        break;
      }
    }
    if (matches.length >= 3) break;
  }

  return cleanText(matches.length ? matches.join('; ') : 'No saved ticket matched this draw.').slice(0, 900);
}

async function sendTemplate(input: {
  recipient: string;
  pdfUrl: string;
  filename: string;
  lotteryAndDraw: string;
  drawDate: string;
  ticketCheck: string;
}): Promise<SendResult> {
  const token = getServerEnv('WHATSAPP_ACCESS_TOKEN');
  const phoneNumberId = getServerEnv('WHATSAPP_PHONE_NUMBER_ID');
  if (!token || !phoneNumberId) {
    return {
      ok: false,
      retryable: false,
      code: 'CONFIG_MISSING',
      message: 'WhatsApp sender credentials are not configured.',
    };
  }

  let url: URL;
  try {
    url = new URL(input.pdfUrl);
    if (url.protocol !== 'https:') throw new Error('PDF URL must use HTTPS.');
  } catch {
    return { ok: false, retryable: false, code: 'PDF_URL_INVALID', message: 'Official PDF link is invalid.' };
  }

  const version = getServerEnv('WHATSAPP_GRAPH_API_VERSION') || 'v27.0';
  const response = await fetch(`https://graph.facebook.com/${version}/${encodeURIComponent(phoneNumberId)}/messages`, {
    method: 'POST',
    headers: {
      Authorization: `Bearer ${token}`,
      'Content-Type': 'application/json',
    },
    body: JSON.stringify({
      messaging_product: 'whatsapp',
      recipient_type: 'individual',
      to: input.recipient.replace(/^\+/, ''),
      type: 'template',
      template: {
        name: WHATSAPP_RESULT_TEMPLATE_NAME,
        language: { code: WHATSAPP_RESULT_TEMPLATE_LANGUAGE },
        components: [
          {
            type: 'header',
            parameters: [{
              type: 'document',
              document: { link: url.toString(), filename: input.filename },
            }],
          },
          {
            type: 'body',
            parameters: [
              { type: 'text', text: input.lotteryAndDraw },
              { type: 'text', text: input.drawDate },
              { type: 'text', text: input.ticketCheck },
            ],
          },
        ],
      },
    }),
    signal: AbortSignal.timeout(15_000),
  });

  const payload = await response.json().catch(() => ({})) as {
    messages?: Array<{ id?: string }>;
    error?: { code?: number | string; message?: string; error_subcode?: number | string };
  };
  if (response.ok) return { ok: true, messageId: payload.messages?.[0]?.id };

  const classified = classifyMetaDeliveryError(response.status, payload.error?.code);
  return {
    ok: false,
    retryable: classified.retryable,
    code: classified.code,
    message: sanitizeErrorMessage(payload.error?.message || `WhatsApp API returned HTTP ${response.status}`),
  };
}

export async function enqueueOfficialDrawWhatsappResults(input: {
  drawId: string;
  official: boolean;
  hasPdf: boolean;
}): Promise<number> {
  if (!input.official || !input.hasPdf) return 0;

  const draw = await prisma.draw.findUnique({
    where: { id: input.drawId },
    select: {
      id: true,
      status: true,
      verificationLevel: true,
      sourceDocumentUrl: true,
      publishedAt: true,
    },
  });
  if (!draw || draw.status !== 'PUBLISHED' || draw.verificationLevel !== 'OFFICIAL' || !draw.sourceDocumentUrl) {
    return 0;
  }
  try {
    if (new URL(draw.sourceDocumentUrl).protocol !== 'https:') return 0;
  } catch {
    return 0;
  }

  const now = new Date();
  const memberships = await prisma.razorpayMembership.findMany({
    where: {
      status: 'ACTIVE',
      whatsappOptedIn: true,
      consentedAt: { not: null },
      whatsappOptedOutAt: null,
      accessRevokedReason: null,
      planCode: { not: 'live_test' },
      currentPeriodStart: { lte: draw.publishedAt || now },
      currentPeriodEnd: { gt: now },
    },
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
    },
  });
  if (memberships.length === 0) return 0;

  const phoneHashes = Array.from(new Set(memberships.map((m) => m.phoneHash)));
  const whatsappSubs = await prisma.whatsappSubscription.findMany({
    where: { phoneHash: { in: phoneHashes } },
    select: { phoneHash: true, status: true, consentedAt: true, optedOutAt: true },
  });
  const subByHash = new Map(whatsappSubs.map((sub) => [sub.phoneHash, sub]));

  const eligibleMemberships = memberships.filter((membership) =>
    evaluateMembershipEligibility(membership, subByHash.get(membership.phoneHash), now).eligible,
  );
  if (eligibleMemberships.length === 0) return 0;

  const existingPrimary = await prisma.whatsappResultDelivery.findMany({
    where: {
      drawId: input.drawId,
      membershipId: { in: eligibleMemberships.map((m) => m.id) },
      parentDeliveryId: null,
    },
    select: { membershipId: true },
  });
  const alreadyQueued = new Set(existingPrimary.map((row) => row.membershipId));
  const pendingMemberships = eligibleMemberships.filter((m) => !alreadyQueued.has(m.id));
  if (pendingMemberships.length === 0) return 0;

  const inserted = await prisma.whatsappResultDelivery.createMany({
    data: pendingMemberships.map(({ id }) => ({
      drawId: input.drawId,
      membershipId: id,
      triggerType: 'AUTO',
    })),
    skipDuplicates: true,
  });
  return inserted.count;
}

export function buildTemplatePreviewForDraw(input: {
  drawNumber: string;
  drawDate: Date;
  lotteryName: string;
  sourceDocumentUrl: string;
  ticketCheck?: string;
}) {
  const filename = `${input.drawNumber.replace(/[^A-Za-z0-9_-]/g, '_')}_result.pdf`;
  const lotteryAndDraw = cleanText(`${input.lotteryName} ${input.drawNumber}`).slice(0, 200);
  const drawDate = formatDrawDate(input.drawDate);
  const ticketCheck = cleanText(input.ticketCheck || 'No saved ticket matched this draw.').slice(0, 900);
  return {
    templateName: WHATSAPP_RESULT_TEMPLATE_NAME,
    language: WHATSAPP_RESULT_TEMPLATE_LANGUAGE,
    filename,
    pdfUrl: input.sourceDocumentUrl,
    bodyParameters: [
      { index: 1, label: 'Lottery & draw', value: lotteryAndDraw },
      { index: 2, label: 'Draw date', value: drawDate },
      { index: 3, label: 'Ticket check summary', value: ticketCheck },
    ],
  };
}

export async function sendApprovedDrawTemplateToNumber(input: {
  recipient: string;
  drawNumber: string;
  drawDate: Date;
  lotteryName: string;
  sourceDocumentUrl: string;
  ticketCheck?: string;
}): Promise<SendResult> {
  const preview = buildTemplatePreviewForDraw(input);
  return sendTemplate({
    recipient: input.recipient,
    pdfUrl: preview.pdfUrl,
    filename: preview.filename,
    lotteryAndDraw: preview.bodyParameters[0].value,
    drawDate: preview.bodyParameters[1].value,
    ticketCheck: preview.bodyParameters[2].value,
  });
}

export async function deliverDeliveryIdsNow(deliveryIds: string[], dataKey: string) {
  const totals = { queued: deliveryIds.length, sent: 0, skipped: 0, retry: 0, failed: 0 };
  for (let offset = 0; offset < deliveryIds.length; offset += CONCURRENCY) {
    const batch = deliveryIds.slice(offset, offset + CONCURRENCY);
    const results = await Promise.all(batch.map((id) => deliverOne(id, dataKey)));
    for (const status of results) totals[status] += 1;
  }
  return totals;
}

async function deliverOne(deliveryId: string, dataKey: string): Promise<'sent' | 'skipped' | 'retry' | 'failed'> {
  const now = new Date();
  const claim = await prisma.whatsappResultDelivery.updateMany({
    where: {
      id: deliveryId,
      status: 'QUEUED',
      providerMessageId: null,
      nextAttemptAt: { lte: now },
    },
    data: {
      status: 'SENDING',
      attemptCount: { increment: 1 },
      claimedAt: now,
      lastAttemptAt: now,
    },
  });
  if (claim.count === 0) return 'skipped';

  const delivery = await prisma.whatsappResultDelivery.findUnique({
    where: { id: deliveryId },
    select: {
      id: true,
      attemptCount: true,
      providerMessageId: true,
      membership: {
        select: {
          planCode: true,
          status: true,
          phoneHash: true,
          phoneEncrypted: true,
          watchlistUserId: true,
          whatsappOptedIn: true,
          consentedAt: true,
          whatsappOptedOutAt: true,
          accessRevokedReason: true,
          currentPeriodStart: true,
          currentPeriodEnd: true,
        },
      },
      draw: {
        select: {
          status: true,
          drawNumber: true,
          drawDate: true,
          verificationLevel: true,
          sourceDocumentUrl: true,
          lotteryId: true,
          lottery: { select: { name: true } },
          prizes: {
            select: {
              category: true,
              amount: true,
              winningNumbers: { select: { number: true, displayNumber: true } },
            },
          },
        },
      },
    },
  });

  if (!delivery || delivery.providerMessageId) {
    return 'skipped';
  }

  const whatsappSub = await prisma.whatsappSubscription.findUnique({
    where: { phoneHash: delivery.membership.phoneHash },
    select: { status: true, consentedAt: true, optedOutAt: true },
  });

  const eligibility = evaluateMembershipEligibility(delivery.membership, whatsappSub, now);
  if (!eligibility.eligible) {
    await prisma.whatsappResultDelivery.update({
      where: { id: deliveryId },
      data: {
        status: 'SKIPPED',
        errorCode: eligibility.reason,
        errorMessage: 'Membership is inactive, expired, or opted out.',
        claimedAt: null,
      },
    });
    return 'skipped';
  }

  if (
    delivery.draw.status !== 'PUBLISHED' ||
    delivery.draw.verificationLevel !== 'OFFICIAL' ||
    !delivery.draw.sourceDocumentUrl
  ) {
    await prisma.whatsappResultDelivery.update({
      where: { id: deliveryId },
      data: {
        status: 'SKIPPED',
        errorCode: 'OFFICIAL_PDF_MISSING',
        errorMessage: 'No official result PDF is available.',
        claimedAt: null,
      },
    });
    return 'skipped';
  }

  try {
    const recipient = await decryptWhatsAppPhone(delivery.membership.phoneEncrypted, dataKey);
    const savedTickets = delivery.membership.watchlistUserId
      ? await prisma.ticketWatchlist.findMany({
          where: { userId: delivery.membership.watchlistUserId, lotteryId: delivery.draw.lotteryId, active: true },
          select: { ticketNumber: true, series: true },
          take: 100,
        })
      : [];
    const filename = `${delivery.draw.drawNumber.replace(/[^A-Za-z0-9_-]/g, '_')}_result.pdf`;
    const result = await sendTemplate({
      recipient,
      pdfUrl: delivery.draw.sourceDocumentUrl,
      filename,
      lotteryAndDraw: cleanText(`${delivery.draw.lottery.name} ${delivery.draw.drawNumber}`).slice(0, 200),
      drawDate: formatDrawDate(delivery.draw.drawDate),
      ticketCheck: ticketCheckText(savedTickets, delivery.draw.prizes),
    });

    if (result.ok) {
      const sentAt = new Date();
      await prisma.whatsappResultDelivery.update({
        where: { id: deliveryId },
        data: {
          status: 'SENT',
          providerStatus: 'ACCEPTED',
          providerStatusAt: sentAt,
          sentAt,
          providerMessageId: result.messageId || null,
          claimedAt: null,
          errorCode: null,
          errorMessage: null,
        },
      });
      return 'sent';
    }

    const retry = result.retryable && delivery.attemptCount < WHATSAPP_MAX_DELIVERY_ATTEMPTS;
    const retryMinutes = Math.min(2 ** Math.max(0, delivery.attemptCount - 1), 60);
    await prisma.whatsappResultDelivery.update({
      where: { id: deliveryId },
      data: {
        status: retry ? 'QUEUED' : 'FAILED',
        providerStatus: retry ? null : 'FAILED',
        providerStatusAt: retry ? null : now,
        nextAttemptAt: retry ? new Date(Date.now() + retryMinutes * 60_000) : now,
        claimedAt: null,
        errorCode: result.code.slice(0, 64),
        errorMessage: result.message,
      },
    });
    if (!retry) {
      console.error('[WhatsApp delivery] Permanent or exhausted failure.', {
        deliveryId,
        drawNumber: delivery.draw.drawNumber,
        attemptCount: delivery.attemptCount,
        errorCode: result.code,
      });
    }
    return retry ? 'retry' : 'failed';
  } catch (error: any) {
    const retry = isRetryableException(error) && delivery.attemptCount < WHATSAPP_MAX_DELIVERY_ATTEMPTS;
    const retryMinutes = Math.min(2 ** Math.max(0, delivery.attemptCount - 1), 60);
    const errorCode = String(error?.message || '').includes('decrypt') ? 'DECRYPT_FAILED' : 'DELIVERY_ERROR';
    const sanitized = sanitizeErrorMessage(error?.message || 'Delivery failed.');
    await prisma.whatsappResultDelivery.update({
      where: { id: deliveryId },
      data: {
        status: retry ? 'QUEUED' : 'FAILED',
        providerStatus: retry ? null : 'FAILED',
        providerStatusAt: retry ? null : now,
        nextAttemptAt: retry ? new Date(Date.now() + retryMinutes * 60_000) : now,
        claimedAt: null,
        errorCode,
        errorMessage: sanitized,
      },
    });
    if (!retry) {
      console.error('[WhatsApp delivery] Failed without further retries.', {
        deliveryId,
        drawNumber: delivery.draw.drawNumber,
        attemptCount: delivery.attemptCount,
        errorCode,
      });
    }
    return retry ? 'retry' : 'failed';
  }
}

export async function dispatchQueuedWhatsappResultTemplates(dataKey: string) {
  const now = new Date();
  const staleClaimTime = new Date(now.getTime() - 15 * 60_000);

  // Reconcile recent official results on every scheduled run. The initial queue
  // write happens alongside result publishing, so this catches a transient DB
  // failure there and recovers any missed result while its membership is paid.
  const reconciliationStart = new Date(now.getTime() - 7 * 24 * 60 * 60_000);
  const recentOfficialDraws = await prisma.draw.findMany({
    where: {
      status: 'PUBLISHED',
      verificationLevel: 'OFFICIAL',
      sourceDocumentUrl: { not: null },
      publishedAt: { gte: reconciliationStart, lte: now },
    },
    orderBy: { publishedAt: 'asc' },
    take: 200,
    select: { id: true },
  });
  let recoveredQueued = 0;
  for (const draw of recentOfficialDraws) {
    recoveredQueued += await enqueueOfficialDrawWhatsappResults({
      drawId: draw.id,
      official: true,
      hasPdf: true,
    });
  }

  // Never resend a message that already received a Meta message ID.
  await prisma.whatsappResultDelivery.updateMany({
    where: {
      status: 'SENDING',
      claimedAt: { lt: staleClaimTime },
      providerMessageId: { not: null },
    },
    data: { status: 'SENT', providerStatus: 'ACCEPTED', claimedAt: null },
  });

  await prisma.whatsappResultDelivery.updateMany({
    where: {
      status: 'SENDING',
      claimedAt: { lt: staleClaimTime },
      providerMessageId: null,
      attemptCount: { lt: WHATSAPP_MAX_DELIVERY_ATTEMPTS },
    },
    data: { status: 'QUEUED', claimedAt: null, nextAttemptAt: now },
  });

  await prisma.whatsappResultDelivery.updateMany({
    where: {
      status: 'SENDING',
      claimedAt: { lt: staleClaimTime },
      providerMessageId: null,
      attemptCount: { gte: WHATSAPP_MAX_DELIVERY_ATTEMPTS },
    },
    data: {
      status: 'FAILED',
      providerStatus: 'FAILED',
      providerStatusAt: now,
      claimedAt: null,
      errorCode: 'STALE_SEND_TIMEOUT',
      errorMessage: 'Delivery claim timed out after maximum attempts.',
    },
  });

  const due = await prisma.whatsappResultDelivery.findMany({
    where: {
      status: 'QUEUED',
      providerMessageId: null,
      nextAttemptAt: { lte: now },
    },
    orderBy: { createdAt: 'asc' },
    take: BATCH_SIZE,
    select: { id: true },
  });

  const totals = { queued: due.length, recoveredQueued, sent: 0, skipped: 0, retry: 0, failed: 0 };
  for (let offset = 0; offset < due.length; offset += CONCURRENCY) {
    const batch = due.slice(offset, offset + CONCURRENCY);
    const results = await Promise.all(batch.map(({ id }) => deliverOne(id, dataKey)));
    for (const status of results) totals[status] += 1;
  }

  if (totals.failed > 0 || totals.retry > 0) {
    console.warn('[WhatsApp delivery] Dispatch batch completed with failures/retries.', totals);
  }
  return totals;
}

const PROVIDER_STATUS_RANK: Record<string, number> = {
  ACCEPTED: 1,
  SENT: 2,
  DELIVERED: 3,
  READ: 4,
};

export type MetaStatusUpdate = {
  id?: string;
  status?: string;
  timestamp?: string;
  errors?: Array<{ code?: number | string; title?: string; message?: string }>;
};

export async function applyMetaMessageStatusUpdate(statusEvent: MetaStatusUpdate): Promise<boolean> {
  const providerMessageId = statusEvent.id?.trim();
  const rawStatus = statusEvent.status?.trim().toLowerCase();
  if (!providerMessageId || !rawStatus) return false;

  const existing = await prisma.whatsappResultDelivery.findFirst({
    where: { providerMessageId },
    select: { id: true, status: true, providerStatus: true, deliveredAt: true, readAt: true },
  });
  if (!existing) return false;

  const parsedTs =
    statusEvent.timestamp && /^\d+$/.test(statusEvent.timestamp)
      ? new Date(Number(statusEvent.timestamp) * 1000)
      : new Date();
  const eventTime = Number.isFinite(parsedTs.getTime()) ? parsedTs : new Date();

  if (rawStatus === 'failed') {
    if (existing.providerStatus === 'DELIVERED' || existing.providerStatus === 'READ') {
      return false;
    }
    const err = statusEvent.errors?.[0];
    const errorCode = String(err?.code || 'META_DELIVERY_FAILED').slice(0, 64);
    const errorMessage = sanitizeErrorMessage(err?.message || err?.title || 'Meta reported delivery failure.');
    await prisma.whatsappResultDelivery.update({
      where: { id: existing.id },
      data: {
        status: 'FAILED',
        providerStatus: 'FAILED',
        providerStatusAt: eventTime,
        errorCode,
        errorMessage,
      },
    });
    console.error('[WhatsApp webhook] Meta reported async delivery failure.', {
      deliveryId: existing.id,
      errorCode,
    });
    return true;
  }

  const normalized = rawStatus.toUpperCase();
  const nextRank = PROVIDER_STATUS_RANK[normalized];
  if (!nextRank) return false;

  const currentRank = existing.providerStatus ? (PROVIDER_STATUS_RANK[existing.providerStatus] ?? 0) : 0;
  if (nextRank <= currentRank) return false;

  await prisma.whatsappResultDelivery.update({
    where: { id: existing.id },
    data: {
      providerStatus: normalized,
      providerStatusAt: eventTime,
      ...(normalized === 'DELIVERED' ? { deliveredAt: existing.deliveredAt || eventTime } : {}),
      ...(normalized === 'READ'
        ? {
            deliveredAt: existing.deliveredAt || eventTime,
            readAt: existing.readAt || eventTime,
          }
        : {}),
    },
  });
  return true;
}

export type SafeRetryResult =
  | { ok: true; deliveryId: string }
  | { ok: false; status: number; reason: string };

/**
 * Re-queues a failed delivery ONLY when Meta never accepted a message
 * (`providerMessageId === null`) and the membership + official PDF are still eligible.
 */
export async function safeRetryWhatsappDelivery(
  deliveryId: string,
  now: Date = new Date(),
): Promise<SafeRetryResult> {
  const delivery = await prisma.whatsappResultDelivery.findUnique({
    where: { id: deliveryId },
    select: {
      id: true,
      status: true,
      providerMessageId: true,
      membership: {
        select: {
          planCode: true,
          status: true,
          phoneHash: true,
          phoneEncrypted: true,
          whatsappOptedIn: true,
          consentedAt: true,
          whatsappOptedOutAt: true,
          accessRevokedReason: true,
          currentPeriodStart: true,
          currentPeriodEnd: true,
        },
      },
      draw: {
        select: {
          status: true,
          verificationLevel: true,
          sourceDocumentUrl: true,
        },
      },
    },
  });

  if (!delivery) {
    return { ok: false, status: 404, reason: 'Delivery record not found.' };
  }
  if (delivery.providerMessageId) {
    return {
      ok: false,
      status: 409,
      reason: 'Cannot retry: Meta already accepted this message (providerMessageId is already recorded).',
    };
  }
  if (delivery.status !== 'FAILED') {
    return {
      ok: false,
      status: 409,
      reason: `Cannot retry delivery in status ${delivery.status}; only FAILED deliveries without a Meta message ID can be retried.`,
    };
  }
  if (
    delivery.draw.status !== 'PUBLISHED' ||
    delivery.draw.verificationLevel !== 'OFFICIAL' ||
    !delivery.draw.sourceDocumentUrl
  ) {
    return { ok: false, status: 409, reason: 'Official result PDF is missing for this draw.' };
  }

  const whatsappSub = await prisma.whatsappSubscription.findUnique({
    where: { phoneHash: delivery.membership.phoneHash },
    select: { status: true, consentedAt: true, optedOutAt: true },
  });
  const eligibility = evaluateMembershipEligibility(delivery.membership, whatsappSub, now);
  if (!eligibility.eligible) {
    return {
      ok: false,
      status: 409,
      reason: `Cannot retry: membership is ineligible (${eligibility.reason}).`,
    };
  }

  const updated = await prisma.whatsappResultDelivery.updateMany({
    where: {
      id: deliveryId,
      status: 'FAILED',
      providerMessageId: null,
    },
    data: {
      status: 'QUEUED',
      triggerType: 'SAFE_RETRY',
      providerStatus: null,
      providerStatusAt: null,
      attemptCount: 0,
      manualRetryCount: { increment: 1 },
      nextAttemptAt: now,
      claimedAt: null,
      errorCode: null,
      errorMessage: null,
    },
  });

  if (updated.count === 0) {
    return { ok: false, status: 409, reason: 'Delivery state changed concurrently; reload and inspect before retrying.' };
  }

  return { ok: true, deliveryId };
}
