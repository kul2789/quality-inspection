import { randomUUID } from 'node:crypto';
import { EXTENSION_BY_MIME, type StorageService, type StoredImage } from './storage.js';

/** In-memory storage for tests. */
export class MemoryStorageService implements StorageService {
  readonly files = new Map<string, StoredImage>();

  async save(bytes: Buffer, mimeType: string): Promise<string> {
    const key = `${randomUUID()}.${EXTENSION_BY_MIME[mimeType] ?? 'bin'}`;
    this.files.set(key, { bytes, mimeType });
    return key;
  }

  async read(key: string): Promise<StoredImage | null> {
    return this.files.get(key) ?? null;
  }
}
