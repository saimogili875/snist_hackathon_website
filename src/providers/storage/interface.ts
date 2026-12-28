export interface StoredObjectMeta {
  key: string;
  sizeBytes: number;
  mimeType: string;
}

export interface StorageProvider {
  putPrivate(params: { key: string; bytes: Buffer; mimeType: string }): Promise<StoredObjectMeta>;
  getPrivate(key: string): Promise<{ bytes: Buffer; mimeType: string }>;
  deletePrivate(key: string): Promise<void>;
}
