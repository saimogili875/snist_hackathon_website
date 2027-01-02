import { db } from "@/lib/db";
import { AppError } from "@/lib/errors";
import type { StorageProvider, StoredObjectMeta } from "@/providers/storage/interface";

const SAFE_KEY_PATTERN = /^[a-f0-9-]{36}\.(pdf|pptx)$/;

/**
 * Durable PostgreSQL-backed private storage for uploaded submission files.
 * Works across stateless/non-root containers without persistent local volumes.
 */
export class PostgresStorageProvider implements StorageProvider {
  private assertSafeKey(key: string): void {
    if (!SAFE_KEY_PATTERN.test(key)) {
      throw new AppError(400, "INVALID_FILE_KEY", "Invalid file identifier.");
    }
  }

  async putPrivate(params: {
    key: string;
    bytes: Buffer;
    mimeType: string;
  }): Promise<StoredObjectMeta> {
    this.assertSafeKey(params.key);
    await db.submissionFile.upsert({
      where: { fileKey: params.key },
      update: {
        mimeType: params.mimeType,
        sizeBytes: params.bytes.length,
        data: new Uint8Array(params.bytes),
      },
      create: {
        fileKey: params.key,
        mimeType: params.mimeType,
        sizeBytes: params.bytes.length,
        data: new Uint8Array(params.bytes),
      },
    });
    return {
      key: params.key,
      sizeBytes: params.bytes.length,
      mimeType: params.mimeType,
    };
  }

  async getPrivate(key: string): Promise<{ bytes: Buffer; mimeType: string }> {
    this.assertSafeKey(key);
    const row = await db.submissionFile.findUnique({
      where: { fileKey: key },
      select: { data: true, mimeType: true },
    });
    if (!row) {
      throw new AppError(404, "FILE_NOT_FOUND", "Stored file not found.");
    }
    return {
      bytes: Buffer.from(row.data),
      mimeType: row.mimeType,
    };
  }

  async deletePrivate(key: string): Promise<void> {
    this.assertSafeKey(key);
    await db.submissionFile.deleteMany({ where: { fileKey: key } });
  }
}
