import { randomUUID } from 'node:crypto';
import { mkdir, readFile, writeFile } from 'node:fs/promises';
import { join, resolve } from 'node:path';
import {
  EXTENSION_BY_MIME,
  KEY_PATTERN,
  MIME_BY_EXTENSION,
  type StorageService,
  type StoredImage,
} from './storage.js';

/** Stores photos as files in one folder. Fine for a single server; see README for S3. */
export class LocalStorageService implements StorageService {
  private readonly dir: string;

  constructor(dir: string) {
    this.dir = resolve(dir);
  }

  async save(bytes: Buffer, mimeType: string): Promise<string> {
    const ext = EXTENSION_BY_MIME[mimeType];
    if (!ext) throw new Error(`Unsupported image type ${mimeType}`);
    const key = `${randomUUID()}.${ext}`;
    await mkdir(this.dir, { recursive: true });
    await writeFile(join(this.dir, key), bytes, { flag: 'wx' });
    return key;
  }

  async read(key: string): Promise<StoredImage | null> {
    // The key comes from our DB, but validate anyway so a bad value can never escape the folder.
    if (!KEY_PATTERN.test(key)) return null;
    try {
      const bytes = await readFile(join(this.dir, key));
      return { bytes, mimeType: MIME_BY_EXTENSION[key.split('.').pop()!]! };
    } catch (err) {
      if ((err as NodeJS.ErrnoException).code === 'ENOENT') return null;
      throw err;
    }
  }
}
