import { Router, type RequestHandler } from 'express';
import { z } from 'zod';
import { currentUser, requireRole } from '../../http/auth.js';
import { notFound } from '../../http/errors.js';
import { imageUpload } from '../../http/upload.js';
import type { PredictionRateLimiter } from './prediction-rate-limit.js';
import type { PredictionsService } from './predictions.service.js';

export function predictionsRouter(
  service: PredictionsService,
  rateLimiter: PredictionRateLimiter,
): Router {
  const router = Router();

  // Protects the AI provider's quota. Runs before the upload is parsed, so a limited
  // request never stores a photo or calls the AI.
  const limitAiCalls: RequestHandler = async (req, _res, next) => {
    await rateLimiter(currentUser(req).id);
    next();
  };

  router.post('/', requireRole('QUALITY_ENGINEER'), limitAiCalls, imageUpload, async (req, res) => {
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
