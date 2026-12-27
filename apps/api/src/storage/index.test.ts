import { describe, expect, it } from 'vitest';
import { loadConfig } from '../config.js';
import { createStorage } from './index.js';
import { LocalStorageService } from './local-storage.js';
import { S3StorageService } from './s3-storage.js';

const base = { DATABASE_URL: 'postgresql://u@localhost:5432/db' };

describe('createStorage', () => {
  it('uses local disk by default', () => {
    expect(createStorage(loadConfig(base))).toBeInstanceOf(LocalStorageService);
  });

  it('uses S3 when STORAGE_DRIVER=s3', () => {
    const config = loadConfig({
      ...base,
      STORAGE_DRIVER: 's3',
      S3_BUCKET: 'b',
      AWS_REGION: 'ap-south-1',
    });
    expect(createStorage(config)).toBeInstanceOf(S3StorageService);
  });
});
