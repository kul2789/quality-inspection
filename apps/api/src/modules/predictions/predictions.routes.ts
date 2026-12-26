import { Router } from 'express';
import { rateLimit } from 'express-rate-limit';
import { z } from 'zod';
import { currentUser, requireRole } from '../../http/auth.js';
import { AppError, notFound } from '../../http/errors.js';
import { imageUpload } from '../../http/upload.js';
import type { PredictionsService } from './predictions.service.js';

export function predictionsRouter(
  service: PredictionsService,
  options: { predictionsPerHour: number },
): Router {
  const router = Router();

  // Protects the AI provider's quota from a single user hammering the upload.
  const limiter = rateLimit({
    windowMs: 60 * 60 * 1000,
    limit: options.predictionsPerHour,
    standardHeaders: 'draft-8',
    legacyHeaders: false,
    keyGenerator: (req) => currentUser(req).id,
    handler: (_req, _res, next) =>
      next(new AppError(429, 'RATE_LIMITED', 'Too many uploads, please try again later')),
  });

  router.post('/', requireRole('QUALITY_ENGINEER'), limiter, imageUpload, async (req, res) => {
    const prediction = await service.create(currentUser(req), req.file!);
    res.status(201).json(prediction);
  });

  router.get('/:id/image', async (req, res) => {
    const id = z.uuid().safeParse(req.params.id);
    if (!id.success) throw notFound('Image not found');

    const image = await service.getImage(id.data);
    res
      .type(image.mimeType)
      // Photos never change once uploaded.
      .set('Cache-Control', 'private, max-age=86400, immutable')
      .send(image.bytes);
  });

  return router;
}
