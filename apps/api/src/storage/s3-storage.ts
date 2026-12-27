import { randomUUID } from 'node:crypto';
import { GetObjectCommand, NoSuchKey, PutObjectCommand, type S3Client } from '@aws-sdk/client-s3';
import {
  EXTENSION_BY_MIME,
  KEY_PATTERN,
  MIME_BY_EXTENSION,
  type StorageService,
  type StoredImage,
} from './storage.js';

/**
 * Stores photos as objects in a private S3 bucket, under `<prefix><uuid>.<ext>`.
 * The key returned to the app (and stored in the DB) has no prefix, so it is the same
 * key the local disk uses, and existing photos can be copied over with `aws s3 sync`.
 * Credentials come from the default AWS chain (an EC2 instance role in production).
 */
export class S3StorageService implements StorageService {
  constructor(
    private readonly s3: S3Client,
    private readonly bucket: string,
    private readonly prefix = 'photos/',
  ) {}

  async save(bytes: Buffer, mimeType: string): Promise<string> {
    const ext = EXTENSION_BY_MIME[mimeType];
    if (!ext) throw new Error(`Unsupported image type ${mimeType}`);
    const key = `${randomUUID()}.${ext}`;
    await this.s3.send(
      new PutObjectCommand({
        Bucket: this.bucket,
        Key: this.prefix + key,
        Body: bytes,
        ContentType: mimeType,
        // Never overwrite an existing photo (same guarantee as the local `wx` flag).
        IfNoneMatch: '*',
      }),
    );
    return key;
  }

  async read(key: string): Promise<StoredImage | null> {
    // The key comes from our DB, but validate anyway so a bad value can't reach other objects.
    if (!KEY_PATTERN.test(key)) return null;
    try {
      const res = await this.s3.send(
        new GetObjectCommand({ Bucket: this.bucket, Key: this.prefix + key }),
      );
      if (!res.Body) return null;
      const bytes = Buffer.from(await res.Body.transformToByteArray());
      // The type comes from our own key, not from object metadata.
      return { bytes, mimeType: MIME_BY_EXTENSION[key.split('.').pop()!]! };
    } catch (err) {
      if (err instanceof NoSuchKey) return null;
      throw err;
    }
  }
}
