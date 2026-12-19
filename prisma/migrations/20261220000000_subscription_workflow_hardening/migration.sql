ALTER TABLE "RazorpayMembership"
    ALTER COLUMN "consentedAt" DROP NOT NULL,
    ADD COLUMN "whatsappOptedIn" BOOLEAN NOT NULL DEFAULT true,
    ADD COLUMN "lastPaymentStatus" TEXT,
    ADD COLUMN "lastEventAt" TIMESTAMP(3),
    ADD COLUMN "lastEventType" TEXT,
    ADD COLUMN "cancelledAt" TIMESTAMP(3),
    ADD COLUMN "pausedAt" TIMESTAMP(3),
    ADD COLUMN "haltedAt" TIMESTAMP(3),
    ADD COLUMN "expiredAt" TIMESTAMP(3),
    ADD COLUMN "refundedAt" TIMESTAMP(3),
    ADD COLUMN "disputedAt" TIMESTAMP(3),
    ADD COLUMN "accessRevokedReason" TEXT;

CREATE INDEX "RazorpayMembership_latestPaymentId_idx"
    ON "RazorpayMembership"("latestPaymentId");

CREATE TABLE "RazorpayMembershipPayment" (
    "id" TEXT NOT NULL,
    "membershipId" TEXT NOT NULL,
    "razorpayPaymentId" TEXT NOT NULL,
    "razorpaySubscriptionId" TEXT NOT NULL,
    "status" TEXT NOT NULL,
    "amountPaise" INTEGER,
    "refundStatus" TEXT,
    "disputeStatus" TEXT,
    "paidAt" TIMESTAMP(3),
    "refundedAt" TIMESTAMP(3),
    "disputedAt" TIMESTAMP(3),
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "RazorpayMembershipPayment_pkey" PRIMARY KEY ("id")
);

CREATE UNIQUE INDEX "RazorpayMembershipPayment_razorpayPaymentId_key"
    ON "RazorpayMembershipPayment"("razorpayPaymentId");
CREATE INDEX "RazorpayMembershipPayment_membershipId_status_idx"
    ON "RazorpayMembershipPayment"("membershipId", "status");
CREATE INDEX "RazorpayMembershipPayment_razorpaySubscriptionId_idx"
    ON "RazorpayMembershipPayment"("razorpaySubscriptionId");

ALTER TABLE "RazorpayMembershipPayment"
    ADD CONSTRAINT "RazorpayMembershipPayment_membershipId_fkey"
    FOREIGN KEY ("membershipId") REFERENCES "RazorpayMembership"("id") ON DELETE CASCADE ON UPDATE CASCADE;

ALTER TABLE "WhatsappResultDelivery"
    ADD COLUMN "providerStatus" TEXT,
    ADD COLUMN "providerStatusAt" TIMESTAMP(3),
    ADD COLUMN "manualRetryCount" INTEGER NOT NULL DEFAULT 0,
    ADD COLUMN "lastAttemptAt" TIMESTAMP(3),
    ADD COLUMN "deliveredAt" TIMESTAMP(3),
    ADD COLUMN "readAt" TIMESTAMP(3);

CREATE INDEX "WhatsappResultDelivery_providerMessageId_idx"
    ON "WhatsappResultDelivery"("providerMessageId");

ALTER TABLE "RazorpayWebhookEvent"
    ADD COLUMN "subscriptionId" TEXT,
    ADD COLUMN "paymentId" TEXT,
    ADD COLUMN "eventCreatedAt" TIMESTAMP(3),
    ADD COLUMN "outcome" TEXT,
    ADD COLUMN "note" TEXT;

CREATE INDEX "RazorpayWebhookEvent_subscriptionId_createdAt_idx"
    ON "RazorpayWebhookEvent"("subscriptionId", "createdAt");
