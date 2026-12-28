import type { StorageProvider } from "@/providers/storage/interface";
import { LocalPrivateStorageProvider } from "@/providers/storage/local-private.provider";

let cachedStorage: StorageProvider | null = null;

export function getStorageProvider(): StorageProvider {
  if (!cachedStorage) {
    cachedStorage = new LocalPrivateStorageProvider();
  }
  return cachedStorage;
}
