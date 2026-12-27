import { S3Client } from '@aws-sdk/client-s3';
import type { Config } from '../config.js';
import { LocalStorageService } from './local-storage.js';
import { S3StorageService } from './s3-storage.js';
import type { StorageService } from './storage.js';

/** Picks the photo store from config. Used by the server and the seed script. */
export function createStorage(config: Config): StorageService {
  if (config.STORAGE_DRIVER === 's3') {
    return new S3StorageService(
      new S3Client({ region: config.AWS_REGION }),
      config.S3_BUCKET!,
      config.S3_PREFIX,
    );
  }
  return new LocalStorageService(config.UPLOAD_DIR);
}

export type { StorageService, StoredImage } from './storage.js';
