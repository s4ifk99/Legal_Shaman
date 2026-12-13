-- Accounts: server-side chat tracking, privacy consent, weekly auto-delete, deletion requests (accounts DB)

ALTER TABLE "users" ADD COLUMN IF NOT EXISTS "auto_delete_weekly" BOOLEAN NOT NULL DEFAULT false;
ALTER TABLE "users" ADD COLUMN IF NOT EXISTS "privacy_consent_at" TIMESTAMPTZ(3);
ALTER TABLE "users" ADD COLUMN IF NOT EXISTS "privacy_consent_version" VARCHAR(32);
ALTER TABLE "users" ADD COLUMN IF NOT EXISTS "last_active_at" TIMESTAMPTZ(3);

CREATE TABLE IF NOT EXISTS "chats" (
    "id" TEXT NOT NULL,
    "user_id" TEXT NOT NULL,
    "case_id" VARCHAR(128),
    "title" VARCHAR(512) NOT NULL DEFAULT 'Your situation',
    "area" VARCHAR(128),
    "summary" JSONB,
    "routing" JSONB,
    "facts" JSONB,
    "state" JSONB,
    "message_count" INTEGER NOT NULL DEFAULT 0,
    "last_message_at" TIMESTAMPTZ(3),
    "created_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMPTZ(3) NOT NULL,
    CONSTRAINT "chats_pkey" PRIMARY KEY ("id")
);
CREATE INDEX IF NOT EXISTS "chats_user_id_updated_at_idx" ON "chats"("user_id", "updated_at");
CREATE INDEX IF NOT EXISTS "chats_created_at_idx" ON "chats"("created_at");

CREATE TABLE IF NOT EXISTS "chat_messages" (
    "id" TEXT NOT NULL,
    "chat_id" TEXT NOT NULL,
    "user_id" TEXT NOT NULL,
    "role" VARCHAR(16) NOT NULL,
    "content" TEXT NOT NULL,
    "meta" JSONB,
    "created_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    CONSTRAINT "chat_messages_pkey" PRIMARY KEY ("id")
);
CREATE INDEX IF NOT EXISTS "chat_messages_chat_id_created_at_idx" ON "chat_messages"("chat_id", "created_at");
CREATE INDEX IF NOT EXISTS "chat_messages_user_id_idx" ON "chat_messages"("user_id");
CREATE INDEX IF NOT EXISTS "chat_messages_created_at_idx" ON "chat_messages"("created_at");

CREATE TABLE IF NOT EXISTS "data_deletion_requests" (
    "id" TEXT NOT NULL,
    "user_id" TEXT,
    "email" VARCHAR(255) NOT NULL,
    "details" TEXT,
    "status" VARCHAR(32) NOT NULL DEFAULT 'open',
    "emailed_at" TIMESTAMPTZ(3),
    "resolved_at" TIMESTAMPTZ(3),
    "created_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    CONSTRAINT "data_deletion_requests_pkey" PRIMARY KEY ("id")
);
CREATE INDEX IF NOT EXISTS "data_deletion_requests_status_created_at_idx" ON "data_deletion_requests"("status", "created_at");

DO $$
BEGIN
  ALTER TABLE "chats" ADD CONSTRAINT "chats_user_id_fkey"
    FOREIGN KEY ("user_id") REFERENCES "users"("id") ON DELETE CASCADE ON UPDATE CASCADE;
EXCEPTION WHEN duplicate_object THEN NULL;
END $$;

DO $$
BEGIN
  ALTER TABLE "chat_messages" ADD CONSTRAINT "chat_messages_chat_id_fkey"
    FOREIGN KEY ("chat_id") REFERENCES "chats"("id") ON DELETE CASCADE ON UPDATE CASCADE;
EXCEPTION WHEN duplicate_object THEN NULL;
END $$;

DO $$
BEGIN
  ALTER TABLE "chat_messages" ADD CONSTRAINT "chat_messages_user_id_fkey"
    FOREIGN KEY ("user_id") REFERENCES "users"("id") ON DELETE CASCADE ON UPDATE CASCADE;
EXCEPTION WHEN duplicate_object THEN NULL;
END $$;

DO $$
BEGIN
  ALTER TABLE "data_deletion_requests" ADD CONSTRAINT "data_deletion_requests_user_id_fkey"
    FOREIGN KEY ("user_id") REFERENCES "users"("id") ON DELETE SET NULL ON UPDATE CASCADE;
EXCEPTION WHEN duplicate_object THEN NULL;
END $$;
