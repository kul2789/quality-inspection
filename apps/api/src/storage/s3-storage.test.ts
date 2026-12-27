import {
  GetObjectCommand,
  type GetObjectCommandOutput,
  NoSuchKey,
  PutObjectCommand,
  S3Client,
  S3ServiceException,
} from '@aws-sdk/client-s3';
import { mockClient } from 'aws-sdk-client-mock';
import { beforeEach, describe, expect, it } from 'vitest';
import { S3StorageService } from './s3-storage.js';

const s3 = mockClient(S3Client);
const BUCKET = 'qi-photos-test';
const KEY = '00000000-0000-4000-8000-000000000000.png';

/** The part of the SDK's response stream that the service uses. */
const body = (bytes: Buffer) =>
  ({
    transformToByteArray: async () => new Uint8Array(bytes),
  }) as unknown as GetObjectCommandOutput['Body'];

let storage: S3StorageService;
beforeEach(() => {
  s3.reset();
  storage = new S3StorageService(new S3Client({ region: 'ap-south-1' }), BUCKET, 'photos/');
});

describe('S3StorageService.save', () => {
  it('uploads under <prefix><uuid>.<ext> and returns the key without the prefix', async () => {
    s3.on(PutObjectCommand).resolves({});
    const key = await storage.save(Buffer.from('png-bytes'), 'image/png');

    expect(key).toMatch(/^[0-9a-f-]{36}\.png$/);
    const calls = s3.commandCalls(PutObjectCommand);
    expect(calls).toHaveLength(1);
    expect(calls[0]!.args[0].input).toEqual({
      Bucket: BUCKET,
      Key: `photos/${key}`,
      Body: Buffer.from('png-bytes'),
      ContentType: 'image/png',
      IfNoneMatch: '*',
    });
  });

  it('rejects unsupported types without calling S3', async () => {
    await expect(storage.save(Buffer.from('x'), 'image/gif')).rejects.toThrow(/Unsupported/);
    expect(s3.calls()).toHaveLength(0);
  });

  it('lets S3 errors through (e.g. access denied), so the request fails loudly', async () => {
    s3.on(PutObjectCommand).rejects(
      new S3ServiceException({
        name: 'AccessDenied',
        $fault: 'client',
        $metadata: { httpStatusCode: 403 },
      }),
    );
    await expect(storage.save(Buffer.from('x'), 'image/png')).rejects.toThrow();
  });
});

describe('S3StorageService.read', () => {
  it('returns the bytes, with the type taken from the key', async () => {
    s3.on(GetObjectCommand, { Bucket: BUCKET, Key: `photos/${KEY}` }).resolves({
      Body: body(Buffer.from('png-bytes')),
      ContentType: 'text/html', // object metadata is ignored
    });

    expect(await storage.read(KEY)).toEqual({
      bytes: Buffer.from('png-bytes'),
      mimeType: 'image/png',
    });
  });

  it('returns null when the object does not exist', async () => {
    s3.on(GetObjectCommand).rejects(new NoSuchKey({ message: 'missing', $metadata: {} }));
    expect(await storage.read(KEY)).toBeNull();
  });

  it.each(['../../etc/passwd', '../secret.png', 'a/b.png', 'x.exe', 'photos/' + KEY])(
    'refuses the key %j without calling S3',
    async (key) => {
      expect(await storage.read(key)).toBeNull();
      expect(s3.calls()).toHaveLength(0);
    },
  );

  it('lets other S3 errors through', async () => {
    s3.on(GetObjectCommand).rejects(new Error('network down'));
    await expect(storage.read(KEY)).rejects.toThrow('network down');
  });
});
