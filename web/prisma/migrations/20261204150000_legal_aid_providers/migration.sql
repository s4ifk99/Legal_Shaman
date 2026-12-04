-- CreateTable
CREATE TABLE "legal_aid_providers" (
    "id" TEXT NOT NULL,
    "office_key" VARCHAR(255) NOT NULL,
    "kind" VARCHAR(16) NOT NULL DEFAULT 'office',
    "name" VARCHAR(512) NOT NULL,
    "address_lines" TEXT[],
    "city" VARCHAR(255),
    "county" VARCHAR(255),
    "postcode" VARCHAR(32) NOT NULL,
    "phone" VARCHAR(64),
    "latitude" DOUBLE PRECISION,
    "longitude" DOUBLE PRECISION,
    "gov_categories" TEXT[],
    "subcategories" TEXT[],
    "parent_office_key" VARCHAR(255),
    "active" BOOLEAN NOT NULL DEFAULT true,
    "content_hash" VARCHAR(40) NOT NULL,
    "last_seen_month" VARCHAR(7) NOT NULL,
    "first_seen_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "last_seen_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "inactivated_at" TIMESTAMPTZ(3),
    "created_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMPTZ(3) NOT NULL,

    CONSTRAINT "legal_aid_providers_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "legal_aid_import_runs" (
    "id" TEXT NOT NULL,
    "started_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "finished_at" TIMESTAMPTZ(3),
    "status" VARCHAR(24) NOT NULL DEFAULT 'running',
    "source_url" TEXT,
    "source_filename" TEXT,
    "source_sha256" VARCHAR(64),
    "source_month" VARCHAR(7),
    "rows_parsed" INTEGER NOT NULL DEFAULT 0,
    "added" INTEGER NOT NULL DEFAULT 0,
    "updated" INTEGER NOT NULL DEFAULT 0,
    "unchanged" INTEGER NOT NULL DEFAULT 0,
    "reactivated" INTEGER NOT NULL DEFAULT 0,
    "inactivated" INTEGER NOT NULL DEFAULT 0,
    "active_total" INTEGER NOT NULL DEFAULT 0,
    "index_upserted" INTEGER NOT NULL DEFAULT 0,
    "index_deleted" INTEGER NOT NULL DEFAULT 0,
    "error" TEXT,

    CONSTRAINT "legal_aid_import_runs_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE UNIQUE INDEX "legal_aid_providers_office_key_key" ON "legal_aid_providers"("office_key");

-- CreateIndex
CREATE INDEX "legal_aid_providers_active_idx" ON "legal_aid_providers"("active");

-- CreateIndex
CREATE INDEX "legal_aid_providers_postcode_idx" ON "legal_aid_providers"("postcode");

-- CreateIndex
CREATE INDEX "legal_aid_providers_name_idx" ON "legal_aid_providers"("name");

-- CreateIndex
CREATE INDEX "legal_aid_import_runs_started_at_idx" ON "legal_aid_import_runs"("started_at");
