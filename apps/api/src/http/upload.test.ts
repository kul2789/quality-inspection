import { describe, expect, it } from 'vitest';
import { detectImageType } from './upload.js';

const PNG = Buffer.from(
  'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mNkYAAAAAYAAjCB0C8AAAAASUVORK5CYII=',
  'base64',
);
const JPEG = Buffer.from([0xff, 0xd8, 0xff, 0xe0, 0x00, 0x10, 0x4a, 0x46, 0x49, 0x46, 0x00, 0x01]);
const GIF = Buffer.from('GIF89a\x01\x00\x01\x00\x00\x00\x00;', 'binary');

describe('detectImageType', () => {
  it('detects PNG and JPEG from magic bytes', async () => {
    expect(await detectImageType(PNG)).toBe('image/png');
    expect(await detectImageType(JPEG)).toBe('image/jpeg');
  });

  it.each([
    ['plain text', Buffer.from('hello, I am definitely a jpg')],
    ['a GIF (valid image, not allowed)', GIF],
    ['a PDF', Buffer.from('%PDF-1.7\n')],
  ])('rejects %s', async (_case, bytes) => {
    await expect(detectImageType(bytes)).rejects.toMatchObject({
      status: 400,
      code: 'INVALID_FILE',
    });
  });
});
