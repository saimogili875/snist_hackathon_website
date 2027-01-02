-- Additive durable storage table for uploaded submission files (replaces ephemeral local disk in Docker/cloud)
CREATE TABLE "submission_files" (
    "id" UUID NOT NULL DEFAULT gen_random_uuid(),
    "file_key" TEXT NOT NULL,
    "mime_type" TEXT NOT NULL,
    "size_bytes" INTEGER NOT NULL,
    "data" BYTEA NOT NULL,
    "created_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "submission_files_pkey" PRIMARY KEY ("id")
);

CREATE UNIQUE INDEX "submission_files_file_key_key" ON "submission_files"("file_key");
ALTER TABLE "submission_files" ADD CONSTRAINT "submission_files_size_check" CHECK ("size_bytes" > 0 AND "size_bytes" <= 10485760);
