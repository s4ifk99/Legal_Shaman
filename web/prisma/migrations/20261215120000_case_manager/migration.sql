-- Case Manager: subscriptions, managed cases, authorities, case services/messages, service profiles (accounts DB).
-- Apply with: npm run db:migrate:accounts   (never plain prisma migrate deploy)

CREATE TABLE "subscriptions" (
    "id" TEXT NOT NULL,
    "user_id" TEXT NOT NULL,
    "stripe_customer_id" VARCHAR(128),
    "stripe_subscription_id" VARCHAR(128),
    "status" VARCHAR(32) NOT NULL,
    "current_period_end" TIMESTAMPTZ(3),
    "cancel_at_period_end" BOOLEAN NOT NULL DEFAULT false,
    "plan" VARCHAR(32) NOT NULL DEFAULT 'case_manager_949',
    "immediate_start_consent_at" TIMESTAMPTZ(3),
    "created_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMPTZ(3) NOT NULL,
    CONSTRAINT "subscriptions_pkey" PRIMARY KEY ("id")
);

CREATE TABLE "managed_cases" (
    "id" TEXT NOT NULL,
    "short_id" VARCHAR(16) NOT NULL,
    "user_id" TEXT NOT NULL,
    "chat_id" VARCHAR(128),
    "status" VARCHAR(32) NOT NULL DEFAULT 'draft',
    "mode" VARCHAR(16) NOT NULL DEFAULT 'approval',
    "mode_changed_at" TIMESTAMPTZ(3),
    "agent_paused" BOOLEAN NOT NULL DEFAULT false,
    "agent_paused_reason" VARCHAR(255),
    "title" VARCHAR(512) NOT NULL DEFAULT 'Your case',
    "area" VARCHAR(128),
    "town" VARCHAR(255),
    "case_summary" JSONB,
    "case_summary_text" TEXT NOT NULL,
    "availability" TEXT,
    "contact_preference" VARCHAR(16) NOT NULL DEFAULT 'inbox_only',
    "inbox_address" VARCHAR(255) NOT NULL,
    "created_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMPTZ(3) NOT NULL,
    CONSTRAINT "managed_cases_pkey" PRIMARY KEY ("id")
);

CREATE TABLE "authorities" (
    "id" TEXT NOT NULL,
    "managed_case_id" TEXT NOT NULL,
    "version" VARCHAR(32) NOT NULL,
    "consent_text_version" VARCHAR(32) NOT NULL,
    "authority_text" TEXT NOT NULL,
    "text_hash" VARCHAR(128) NOT NULL,
    "signed_name" VARCHAR(255) NOT NULL,
    "signed_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "ip" VARCHAR(64),
    "services_consented" JSONB NOT NULL,
    "contact_preference" VARCHAR(16) NOT NULL,
    "mode" VARCHAR(16) NOT NULL,
    "self_driving_ack" BOOLEAN NOT NULL DEFAULT false,
    "self_driving_ack_at" TIMESTAMPTZ(3),
    "self_driving_ack_version" VARCHAR(32),
    CONSTRAINT "authorities_pkey" PRIMARY KEY ("id")
);

CREATE TABLE "case_services" (
    "id" TEXT NOT NULL,
    "managed_case_id" TEXT NOT NULL,
    "provider_ref" VARCHAR(255) NOT NULL,
    "tier" VARCHAR(16) NOT NULL,
    "name" VARCHAR(512) NOT NULL,
    "email" VARCHAR(255),
    "phone" VARCHAR(64),
    "website" TEXT,
    "reason" TEXT,
    "booking_method" VARCHAR(16) NOT NULL DEFAULT 'unknown',
    "approved" BOOLEAN NOT NULL DEFAULT false,
    "approved_at" TIMESTAMPTZ(3),
    "status" VARCHAR(32) NOT NULL DEFAULT 'queued',
    "cost_quote" TEXT,
    "appointment_at" TIMESTAMPTZ(3),
    "appointment_text" TEXT,
    "last_contact_at" TIMESTAMPTZ(3),
    "follow_ups_sent" INTEGER NOT NULL DEFAULT 0,
    "sort_order" INTEGER NOT NULL DEFAULT 0,
    "created_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMPTZ(3) NOT NULL,
    CONSTRAINT "case_services_pkey" PRIMARY KEY ("id")
);

CREATE TABLE "case_messages" (
    "id" TEXT NOT NULL,
    "managed_case_id" TEXT NOT NULL,
    "case_service_id" TEXT,
    "direction" VARCHAR(16) NOT NULL,
    "kind" VARCHAR(32) NOT NULL DEFAULT 'enquiry',
    "status" VARCHAR(16) NOT NULL DEFAULT 'draft',
    "approval_status" VARCHAR(16) NOT NULL DEFAULT 'pending',
    "approved_at" TIMESTAMPTZ(3),
    "send_after" TIMESTAMPTZ(3),
    "reminder_sent_at" TIMESTAMPTZ(3),
    "from_address" VARCHAR(320),
    "to_address" VARCHAR(320),
    "subject" VARCHAR(998) NOT NULL,
    "body" TEXT NOT NULL,
    "original_body" TEXT,
    "raw_ref" TEXT,
    "message_id" VARCHAR(998),
    "in_reply_to" VARCHAR(998),
    "provider_email_id" VARCHAR(255),
    "ai_summary" TEXT,
    "classification" VARCHAR(32),
    "confidence" DOUBLE PRECISION,
    "extracted" JSONB,
    "needs_review" BOOLEAN NOT NULL DEFAULT false,
    "review_reasons" JSONB,
    "reviewed_at" TIMESTAMPTZ(3),
    "error" TEXT,
    "sent_at" TIMESTAMPTZ(3),
    "created_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMPTZ(3) NOT NULL,
    CONSTRAINT "case_messages_pkey" PRIMARY KEY ("id")
);

CREATE TABLE "service_profiles" (
    "id" TEXT NOT NULL,
    "provider_ref" VARCHAR(255) NOT NULL,
    "website" TEXT,
    "booking_url" TEXT,
    "booking_method" VARCHAR(16),
    "phone" VARCHAR(64),
    "email" VARCHAR(255),
    "hours" TEXT,
    "costs_text" TEXT,
    "eligibility" TEXT,
    "what_to_bring" JSONB,
    "accepts_email" BOOLEAN,
    "source_urls" JSONB,
    "last_crawled_at" TIMESTAMPTZ(3),
    "created_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMPTZ(3) NOT NULL,
    CONSTRAINT "service_profiles_pkey" PRIMARY KEY ("id")
);

CREATE UNIQUE INDEX "subscriptions_user_id_key" ON "subscriptions"("user_id");
CREATE UNIQUE INDEX "subscriptions_stripe_subscription_id_key" ON "subscriptions"("stripe_subscription_id");
CREATE INDEX "subscriptions_stripe_customer_id_idx" ON "subscriptions"("stripe_customer_id");
CREATE INDEX "subscriptions_status_current_period_end_idx" ON "subscriptions"("status", "current_period_end");
CREATE UNIQUE INDEX "managed_cases_short_id_key" ON "managed_cases"("short_id");
CREATE UNIQUE INDEX "managed_cases_inbox_address_key" ON "managed_cases"("inbox_address");
CREATE INDEX "managed_cases_user_id_updated_at_idx" ON "managed_cases"("user_id", "updated_at");
CREATE INDEX "managed_cases_status_idx" ON "managed_cases"("status");
CREATE INDEX "authorities_managed_case_id_signed_at_idx" ON "authorities"("managed_case_id", "signed_at");
CREATE UNIQUE INDEX "case_services_managed_case_id_provider_ref_key" ON "case_services"("managed_case_id", "provider_ref");
CREATE INDEX "case_services_email_last_contact_at_idx" ON "case_services"("email", "last_contact_at");
CREATE INDEX "case_messages_managed_case_id_created_at_idx" ON "case_messages"("managed_case_id", "created_at");
CREATE INDEX "case_messages_status_send_after_idx" ON "case_messages"("status", "send_after");
CREATE INDEX "case_messages_needs_review_reviewed_at_idx" ON "case_messages"("needs_review", "reviewed_at");
CREATE INDEX "case_messages_message_id_idx" ON "case_messages"("message_id");
CREATE UNIQUE INDEX "service_profiles_provider_ref_key" ON "service_profiles"("provider_ref");

ALTER TABLE "subscriptions" ADD CONSTRAINT "subscriptions_user_id_fkey" FOREIGN KEY ("user_id") REFERENCES "users"("id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "managed_cases" ADD CONSTRAINT "managed_cases_user_id_fkey" FOREIGN KEY ("user_id") REFERENCES "users"("id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "authorities" ADD CONSTRAINT "authorities_managed_case_id_fkey" FOREIGN KEY ("managed_case_id") REFERENCES "managed_cases"("id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "case_services" ADD CONSTRAINT "case_services_managed_case_id_fkey" FOREIGN KEY ("managed_case_id") REFERENCES "managed_cases"("id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "case_messages" ADD CONSTRAINT "case_messages_managed_case_id_fkey" FOREIGN KEY ("managed_case_id") REFERENCES "managed_cases"("id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "case_messages" ADD CONSTRAINT "case_messages_case_service_id_fkey" FOREIGN KEY ("case_service_id") REFERENCES "case_services"("id") ON DELETE SET NULL ON UPDATE CASCADE;
