-- Firm Hosted Checkout (subscription mode) + webhook idempotency.

ALTER TABLE "organic_referral_partners"
  ADD COLUMN IF NOT EXISTS "stripe_subscription_id" VARCHAR(128);

CREATE UNIQUE INDEX IF NOT EXISTS "organic_referral_partners_stripe_subscription_id_key"
  ON "organic_referral_partners" ("stripe_subscription_id");

CREATE TABLE IF NOT EXISTS "stripe_webhook_events" (
  "event_id" TEXT PRIMARY KEY,
  "event_type" VARCHAR(64) NOT NULL,
  "processed_at" TIMESTAMPTZ(3) NOT NULL DEFAULT NOW()
);
