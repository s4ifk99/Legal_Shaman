-- Organic referral partners: 12-month listing (£299 + VAT). Accounts DB.
-- Apply with: npm run db:migrate:accounts   (never plain prisma migrate deploy)

CREATE TABLE "organic_referral_partners" (
    "id" TEXT NOT NULL,
    "firm_name" VARCHAR(512) NOT NULL,
    "contact_name" VARCHAR(255),
    "contact_email" VARCHAR(255) NOT NULL,
    "website" TEXT,
    "phone" VARCHAR(64),
    "blurb" VARCHAR(2000),
    "practice_areas" JSONB NOT NULL,
    "locations_covered" JSONB NOT NULL,
    "status" VARCHAR(32) NOT NULL DEFAULT 'pending',
    "starts_at" TIMESTAMPTZ(3),
    "ends_at" TIMESTAMPTZ(3),
    "stripe_customer_id" VARCHAR(128),
    "stripe_checkout_session_id" VARCHAR(128),
    "stripe_payment_intent_id" VARCHAR(128),
    "stripe_invoice_id" VARCHAR(128),
    "referral_click_count" INTEGER NOT NULL DEFAULT 0,
    "renewal_reminder_sent_at" TIMESTAMPTZ(3),
    "created_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMPTZ(3) NOT NULL,
    CONSTRAINT "organic_referral_partners_pkey" PRIMARY KEY ("id")
);

CREATE INDEX "organic_referral_partners_status_ends_at_idx" ON "organic_referral_partners"("status", "ends_at");
CREATE INDEX "organic_referral_partners_contact_email_idx" ON "organic_referral_partners"("contact_email");
CREATE INDEX "organic_referral_partners_stripe_customer_id_idx" ON "organic_referral_partners"("stripe_customer_id");
CREATE INDEX "organic_referral_partners_stripe_invoice_id_idx" ON "organic_referral_partners"("stripe_invoice_id");
