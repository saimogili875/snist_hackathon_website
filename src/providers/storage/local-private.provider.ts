import { mkdir, readFile, unlink, writeFile } from "node:fs/promises";
import path from "node:path";
import { getEnv } from "@/lib/env";
import { AppError } from "@/lib/errors";
import type { StorageProvider, StoredObjectMeta } from "@/providers/storage/interface";

const SAFE_KEY_PATTERN = /^[a-f0-9-]{36}\.(pdf|pptx)$/;

/**
 * Private filesystem storage outside `public/` for local development.
 * Uses strict random UUID + extension keys to prevent path traversal.
 */
export class LocalPrivateStorageProvider implements StorageProvider {
  private readonly baseDir: string;

  constructor(baseDir?: string) {
    this.baseDir = path.resolve(baseDir ?? getEnv().PRIVATE_STORAGE_DIR);
  }

  private resolveSafePath(key: string): string {
    if (!SAFE_KEY_PATTERN.test(key)) {
      throw new AppError(400, "INVALID_FILE_KEY", "Invalid file identifier.");
    }
    const resolved = path.resolve(this.baseDir, key);
    if (!resolved.startsWith(`${this.baseDir}${path.sep}`)) {
      throw new AppError(400, "INVALID_FILE_PATH", "Invalid storage path.");
    }
    return resolved;
  }

  async putPrivate(params: {
    key: string;
    bytes: Buffer;
    mimeType: string;
  }): Promise<StoredObjectMeta> {
    const target = this.resolveSafePath(params.key);
    await mkdir(this.baseDir, { recursive: true });
    await writeFile(target, params.bytes);
    return {
      key: params.key,
      sizeBytes: params.bytes.length,
      mimeType: params.mimeType,
    };
  }

  async getPrivate(key: string): Promise<{ bytes: Buffer; mimeType: string }> {
    const target = this.resolveSafePath(key);
    const bytes = await readFile(target);
    const mimeType = key.endsWith(".pdf")
      ? "application/pdf"
      : "application/vnd.openxmlformats-officedocument.presentationml.presentation";
    return { bytes, mimeType };
  }

  async deletePrivate(key: string): Promise<void> {
    const target = this.resolveSafePath(key);
    await unlink(target).catch(() => undefined);
  }
}
