import { ALLOWED_IMAGE_MIME_TYPES, MAX_IMAGE_BYTES } from '@qi/shared';
import type { RequestHandler } from 'express';
import { fileTypeFromBuffer } from 'file-type';
import multer from 'multer';
import { invalidFile } from './errors.js';

const MAX_MB = MAX_IMAGE_BYTES / (1024 * 1024);

const single = multer({
  storage: multer.memoryStorage(),
  limits: { fileSize: MAX_IMAGE_BYTES, files: 1, fields: 0 },
}).single('image');

/** Parses a multipart upload with one `image` field into req.file, mapping limits to 400s. */
export const imageUpload: RequestHandler = (req, res, next) => {
  single(req, res, (err: unknown) => {
    if (err instanceof multer.MulterError) {
      next(
        invalidFile(
          err.code === 'LIMIT_FILE_SIZE'
            ? `Image must be ${MAX_MB} MB or smaller`
            : 'Send exactly one file in the "image" field',
        ),
      );
      return;
    }
    if (err) {
      next(err);
      return;
    }
    if (!req.file || req.file.size === 0) {
      next(invalidFile('No image uploaded (expected multipart field "image")'));
      return;
    }
    next();
  });
};

export type AllowedImageType = (typeof ALLOWED_IMAGE_MIME_TYPES)[number];

/**
 * Detects the real image type from the file's magic bytes. The extension and the
 * client-sent Content-Type are ignored, because both are trivially faked.
 */
export async function detectImageType(bytes: Buffer): Promise<AllowedImageType> {
  const detected = await fileTypeFromBuffer(bytes);
  const mime = detected?.mime as string | undefined;
  if (!mime || !(ALLOWED_IMAGE_MIME_TYPES as readonly string[]).includes(mime)) {
    throw invalidFile('Only JPEG, PNG or WebP images are accepted');
  }
  return mime as AllowedImageType;
}
