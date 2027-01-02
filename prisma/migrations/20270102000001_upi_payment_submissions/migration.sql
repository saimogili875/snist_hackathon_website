-- CreateEnum
CREATE TYPE "PaymentSubmissionStatus" AS ENUM ('SUBMITTED', 'APPROVED', 'REJECTED');

-- CreateTable
CREATE TABLE "payment_submissions" (
    "id" UUID NOT NULL,
    "team_id" UUID NOT NULL,
    "event_id" UUID NOT NULL,
    "amount_paise" INTEGER NOT NULL,
    "utr" TEXT NOT NULL,
    "status" "PaymentSubmissionStatus" NOT NULL DEFAULT 'SUBMITTED',
    "reject_reason" TEXT,
    "submitted_by" UUID NOT NULL,
    "reviewed_by" UUID,
    "reviewed_at" TIMESTAMPTZ(6),
    "created_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMPTZ(6) NOT NULL,

    CONSTRAINT "payment_submissions_pkey" PRIMARY KEY ("id"),
    CONSTRAINT "payment_submissions_utr_format_chk" CHECK ("utr" ~ '^[0-9]{12}$'),
    CONSTRAINT "payment_submissions_amount_positive_chk" CHECK ("amount_paise" > 0),
    CONSTRAINT "payment_submissions_reject_reason_chk" CHECK (
        ("status" <> 'REJECTED')
        OR ("reject_reason" IS NOT NULL AND length(btrim("reject_reason")) > 0)
    ),
    CONSTRAINT "payment_submissions_reviewed_meta_chk" CHECK (
        ("status" = 'SUBMITTED' AND "reviewed_by" IS NULL AND "reviewed_at" IS NULL)
        OR ("status" IN ('APPROVED', 'REJECTED') AND "reviewed_by" IS NOT NULL AND "reviewed_at" IS NOT NULL)
    )
);

-- CreateTable
CREATE TABLE "payment_screenshots" (
    "id" UUID NOT NULL,
    "payment_submission_id" UUID NOT NULL,
    "mime_type" TEXT NOT NULL,
    "size_bytes" INTEGER NOT NULL,
    "data" BYTEA NOT NULL,
    "created_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "payment_screenshots_pkey" PRIMARY KEY ("id"),
    CONSTRAINT "payment_screenshots_size_chk" CHECK ("size_bytes" > 0 AND "size_bytes" <= 2097152),
    CONSTRAINT "payment_screenshots_mime_chk" CHECK ("mime_type" IN ('image/png', 'image/jpeg'))
);

-- CreateIndex
CREATE INDEX "payment_submissions_status_created_at_idx" ON "payment_submissions"("status", "created_at");
CREATE INDEX "payment_submissions_team_id_created_at_idx" ON "payment_submissions"("team_id", "created_at");
CREATE UNIQUE INDEX "payment_submissions_utr_active_key" ON "payment_submissions"("utr") WHERE "status" <> 'REJECTED';
CREATE UNIQUE INDEX "payment_submissions_team_submitted_key" ON "payment_submissions"("team_id") WHERE "status" = 'SUBMITTED';
CREATE UNIQUE INDEX "payment_submissions_team_approved_key" ON "payment_submissions"("team_id") WHERE "status" = 'APPROVED';
CREATE UNIQUE INDEX "payment_screenshots_payment_submission_id_key" ON "payment_screenshots"("payment_submission_id");

-- AddForeignKey
ALTER TABLE "payment_submissions" ADD CONSTRAINT "payment_submissions_team_id_event_id_fkey"
    FOREIGN KEY ("team_id", "event_id") REFERENCES "teams"("id", "event_id") ON DELETE RESTRICT ON UPDATE CASCADE;

ALTER TABLE "payment_submissions" ADD CONSTRAINT "payment_submissions_event_id_fkey"
    FOREIGN KEY ("event_id") REFERENCES "events"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

ALTER TABLE "payment_submissions" ADD CONSTRAINT "payment_submissions_submitted_by_fkey"
    FOREIGN KEY ("submitted_by") REFERENCES "users"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

ALTER TABLE "payment_submissions" ADD CONSTRAINT "payment_submissions_reviewed_by_fkey"
    FOREIGN KEY ("reviewed_by") REFERENCES "users"("id") ON DELETE SET NULL ON UPDATE CASCADE;

ALTER TABLE "payment_screenshots" ADD CONSTRAINT "payment_screenshots_payment_submission_id_fkey"
    FOREIGN KEY ("payment_submission_id") REFERENCES "payment_submissions"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- Data migration: move unfinished Razorpay PAYMENT_PENDING teams back to INCOMPLETE
UPDATE "teams" SET "status" = 'INCOMPLETE' WHERE "status" = 'PAYMENT_PENDING';
