-- Allow optional UTR on payment_submissions while still enforcing 12-digit format and uniqueness when provided
ALTER TABLE "payment_submissions" ALTER COLUMN "utr" DROP NOT NULL;

ALTER TABLE "payment_submissions" DROP CONSTRAINT IF EXISTS "payment_submissions_utr_format_chk";
ALTER TABLE "payment_submissions" DROP CONSTRAINT IF EXISTS "payment_submissions_utr_check";
ALTER TABLE "payment_submissions" ADD CONSTRAINT "payment_submissions_utr_format_chk" CHECK ("utr" IS NULL OR "utr" ~ '^[0-9]{12}$');

DROP INDEX IF EXISTS "payment_submissions_utr_active_key";
CREATE UNIQUE INDEX "payment_submissions_utr_active_key" ON "payment_submissions"("utr") WHERE "status" <> 'REJECTED' AND "utr" IS NOT NULL;
