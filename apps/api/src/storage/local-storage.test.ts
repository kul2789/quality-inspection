import { mkdtemp, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { LocalStorageService } from './local-storage.js';

let dir: string;
let storage: LocalStorageService;

beforeEach(async () => {
  dir = await mkdtemp(join(tmpdir(), 'qi-storage-'));
  storage = new LocalStorageService(dir);
});
afterEach(() => rm(dir, { recursive: true, force: true }));

describe('LocalStorageService', () => {
  it('round-trips an image under a generated key', async () => {
    const key = await storage.save(Buffer.from('png-bytes'), 'image/png');
    expect(key).toMatch(/^[0-9a-f-]{36}\.png$/);
    expect(await storage.read(key)).toEqual({
      bytes: Buffer.from('png-bytes'),
      mimeType: 'image/png',
    });
  });

  it('returns null for an unknown key', async () => {
    expect(await storage.read('00000000-0000-4000-8000-000000000000.jpg')).toBeNull();
  });

  it.each(['../../etc/passwd', '../secret.png', 'a/b.png', 'x.exe'])(
    'refuses the key %j',
    async (key) => {
      expect(await storage.read(key)).toBeNull();
    },
  );

  it('rejects unsupported types', async () => {
    await expect(storage.save(Buffer.from('x'), 'image/gif')).rejects.toThrow(/Unsupported/);
  });
});
