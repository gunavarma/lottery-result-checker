# KeralaDraws WhatsApp Subscription Integration

## Architecture Overview

1. **Checkout (`POST /api/razorpay/create-subscription`)**:
   - Validates normalized E.164 WhatsApp number, explicit recurring billing consent, and explicit WhatsApp opt-in consent.
   - Encrypts the phone number with AES-256-GCM (`encryptWhatsAppPhone`) and indexes by HMAC-SHA256 digest (`hashWhatsAppPhone`) using `WHATSAPP_DATA_ENCRYPTION_KEY`.
   - Creates a Razorpay subscription in `CREATED` state and issues an `HttpOnly` signed membership session cookie (`kd_membership_session`).
   - Does **not** activate WhatsApp alerts on checkout creation.

2. **Client Verification (`POST /api/razorpay/verify-subscription`)**:
   - Verifies `HMAC-SHA256(razorpay_payment_id + "|" + razorpay_subscription_id, key_secret)`.
   - Transitions only `CREATED -> AUTHENTICATED` and records an initial `AUTHORIZED` payment reference.
   - Does **not** activate WhatsApp delivery access on client verification alone.

3. **Authoritative Activation & Lifecycle (`POST /api/webhooks/razorpay`)**:
   - Verifies `x-razorpay-signature` (strictly matching live secret in live mode and test secret in test mode) and requires `x-razorpay-event-id`.
   - Deduplicates by unique `RazorpayWebhookEvent.eventId` and enforces monotonic `lastEventAt` ordering so duplicate or out-of-order webhooks cannot double-create memberships or wrongly revert/reactivate state.
   - Activates `ACTIVE` and syncs `WhatsappSubscription` opt-in only on confirmed paid events (`subscription.activated`, `subscription.charged`, `subscription.resumed`) with valid non-failed payment status and a confirmed future `current_end` date.
   - Suspends/revokes access immediately on `subscription.pending`, `subscription.halted`, `payment.failed`, `invoice.payment_failed`, `subscription.paused`, `subscription.cancelled`, `subscription.completed`, `subscription.expired`, `payment.refunded`, `refund.created`, `refund.processed`, `payment.dispute.created`, and `payment.dispute.lost`, skipping queued deliveries and never extending `currentPeriodEnd` on unpaid renewals.

4. **Result Queueing & Dispatch (`lib/results/persist.ts`, `lib/whatsapp/result-template.ts`, `GET /api/cron/dispatch-whatsapp-results`)**:
   - Queues at most one `WhatsappResultDelivery` per `(drawId, membershipId)` when an `OFFICIAL` result has a valid HTTPS `sourceDocumentUrl` (official LOTIS PDF).
   - Re-checks `evaluateMembershipEligibility` (active paid status, future `currentPeriodEnd`, explicit opt-in, no opt-out in `RazorpayMembership` or `WhatsappSubscription`, no revocation) both at enqueue time and immediately prior to sending.
   - Sends via Meta template `kerala_draw_result_pdf` (`en`) with official PDF document header and draw/ticket-check body parameters.
   - Retries only transient errors with bounded exponential backoff (up to 5 attempts); permanent errors are recorded as `FAILED` immediately without infinite retries.
   - Records `providerMessageId`, `providerStatus` (`ACCEPTED` -> `SENT` -> `DELIVERED` -> `READ` / `FAILED`), timestamps, and attempt counts.

5. **Meta WhatsApp Webhook (`GET/POST /api/webhooks/whatsapp`) & Customer Controls**:
   - Verifies `hub.verify_token` on `GET` and `x-hub-signature-256` (`WHATSAPP_APP_SECRET`) on `POST`.
   - Processes `STOP`, `UNSUBSCRIBE`, `CANCEL`, `END`, `QUIT`, and `DELETE DATA` immediately across both `WhatsappSubscription` and `RazorpayMembership`, skipping queued deliveries.
   - Records `statuses` callbacks (`sent`, `delivered`, `read`, `failed`) by `providerMessageId` so delivery/read claims strictly follow Meta status events.
   - Customers can view subscription status, paid-through date, and opt out at `/whatsapp-subscription/welcome` and `/notification-settings`.

6. **Admin Monitoring & Safe Retry (`GET/POST /api/admin/whatsapp-deliveries`, `/admin`)**:
   - Protected by existing admin authentication (`requireAdminApi`: signed `kd_admin_session` cookie or `ADMIN_SECRET` bearer).
   - Safe retry re-queues `FAILED` rows **only** when `providerMessageId` is `null` and the membership remains eligible, preventing duplicate sends of messages already accepted by Meta.

## Minimum Required Meta Permissions

Grant only the minimum WhatsApp Business Platform permissions required:

- **`whatsapp_business_messaging`** (Required): Send approved template messages via `POST /{phone_number_id}/messages` and receive inbound opt-out/opt-in commands and message status webhooks.
- **`whatsapp_business_management`** (Setup / Read-only operational verification only): Needed only if inspecting the WABA phone number or verifying template approval status (`kerala_draw_result_pdf`) via Meta tools/API.

Do **not** grant unrelated Meta permissions (such as `ads_management`, `ads_read`, `business_management`, `pages_*`, `catalog_management`, or `instagram_*`). Use a dedicated System User token scoped solely to the KeralaDraws WhatsApp Business Account (WABA) and phone number asset.
