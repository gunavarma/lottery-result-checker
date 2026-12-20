-- Allow manually managed WhatsApp subscribers without a fake Razorpay subscription ID.
ALTER TABLE "RazorpayMembership"
  ALTER COLUMN "razorpaySubscriptionId" DROP NOT NULL;

ALTER TABLE "RazorpayMembership"
  ADD COLUMN IF NOT EXISTS "source" TEXT NOT NULL DEFAULT 'RAZORPAY',
  ADD COLUMN IF NOT EXISTS "adminNote" TEXT,
  ADD COLUMN IF NOT EXISTS "createdByAdmin" TEXT;
