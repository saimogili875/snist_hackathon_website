import type { StorageProvider } from "@/providers/storage/interface";
import { LocalPrivateStorageProvider } from "@/providers/storage/local-private.provider";
import { PostgresStorageProvider } from "@/providers/storage/postgres.provider";

let cachedStorage: StorageProvider | null = null;

export function getStorageProvider(): StorageProvider {
  if (!cachedStorage) {
    const useLocal =
      process.env.STORAGE_DRIVER === "local" && process.env.NODE_ENV !== "production";
    cachedStorage = useLocal
      ? new LocalPrivateStorageProvider()
      : new PostgresStorageProvider();
  }
  return cachedStorage;
}
