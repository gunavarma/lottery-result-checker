ALTER TABLE "RazorpayMembership"
    ADD COLUMN "customerName" TEXT,
    ADD COLUMN "customerEmail" TEXT,
    ADD COLUMN "razorpayCustomerId" TEXT,
    ADD COLUMN "nextBillingAt" TIMESTAMP(3);

CREATE INDEX "RazorpayMembership_customerEmail_idx"
    ON "RazorpayMembership"("customerEmail");

ALTER TABLE "WhatsappResultDelivery"
    ADD COLUMN "triggerType" TEXT NOT NULL DEFAULT 'AUTO',
    ADD COLUMN "parentDeliveryId" TEXT,
    ADD COLUMN "initiatedBy" TEXT,
    ADD COLUMN "initiationReason" TEXT;

DROP INDEX IF EXISTS "WhatsappResultDelivery_drawId_membershipId_key";

CREATE INDEX "WhatsappResultDelivery_drawId_membershipId_idx"
    ON "WhatsappResultDelivery"("drawId", "membershipId");

CREATE UNIQUE INDEX "WhatsappResultDelivery_drawId_membershipId_primary_key"
    ON "WhatsappResultDelivery"("drawId", "membershipId")
    WHERE "parentDeliveryId" IS NULL;

CREATE INDEX "WhatsappResultDelivery_parentDeliveryId_idx"
    ON "WhatsappResultDelivery"("parentDeliveryId");

ALTER TABLE "WhatsappResultDelivery"
    ADD CONSTRAINT "WhatsappResultDelivery_parentDeliveryId_fkey"
    FOREIGN KEY ("parentDeliveryId") REFERENCES "WhatsappResultDelivery"("id")
    ON DELETE SET NULL ON UPDATE CASCADE;

CREATE TABLE "WhatsappConsentEvent" (
    "id" TEXT NOT NULL,
    "phoneHash" TEXT NOT NULL,
    "membershipId" TEXT,
    "action" TEXT NOT NULL,
    "source" TEXT NOT NULL,
    "occurredAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "WhatsappConsentEvent_pkey" PRIMARY KEY ("id")
);

CREATE INDEX "WhatsappConsentEvent_phoneHash_occurredAt_idx"
    ON "WhatsappConsentEvent"("phoneHash", "occurredAt");
CREATE INDEX "WhatsappConsentEvent_membershipId_occurredAt_idx"
    ON "WhatsappConsentEvent"("membershipId", "occurredAt");

CREATE TABLE "WhatsappAdminActionAudit" (
    "id" TEXT NOT NULL,
    "actionType" TEXT NOT NULL,
    "initiatedBy" TEXT NOT NULL,
    "drawId" TEXT,
    "membershipId" TEXT,
    "deliveryId" TEXT,
    "targetScope" TEXT NOT NULL,
    "eligibleCount" INTEGER NOT NULL DEFAULT 0,
    "queuedCount" INTEGER NOT NULL DEFAULT 0,
    "sentCount" INTEGER NOT NULL DEFAULT 0,
    "skippedCount" INTEGER NOT NULL DEFAULT 0,
    "failedCount" INTEGER NOT NULL DEFAULT 0,
    "outcome" TEXT NOT NULL,
    "reason" TEXT,
    "summaryJson" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "WhatsappAdminActionAudit_pkey" PRIMARY KEY ("id")
);

CREATE INDEX "WhatsappAdminActionAudit_actionType_createdAt_idx"
    ON "WhatsappAdminActionAudit"("actionType", "createdAt");
CREATE INDEX "WhatsappAdminActionAudit_membershipId_createdAt_idx"
    ON "WhatsappAdminActionAudit"("membershipId", "createdAt");
CREATE INDEX "WhatsappAdminActionAudit_drawId_createdAt_idx"
    ON "WhatsappAdminActionAudit"("drawId", "createdAt");

CREATE TABLE "WebhookHealth" (
    "id" TEXT NOT NULL,
    "provider" TEXT NOT NULL,
    "lastReceivedAt" TIMESTAMP(3),
    "lastSuccessAt" TIMESTAMP(3),
    "lastEventType" TEXT,
    "lastErrorAt" TIMESTAMP(3),
    "lastErrorMessage" TEXT,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "WebhookHealth_pkey" PRIMARY KEY ("id")
);

CREATE UNIQUE INDEX "WebhookHealth_provider_key"
    ON "WebhookHealth"("provider");
