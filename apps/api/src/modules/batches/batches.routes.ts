import { Router } from 'express';
import type { PrismaClient } from '../../db/client.js';
import { toBatchDto } from './batches.mapper.js';

export function batchesRouter(prisma: PrismaClient): Router {
  const router = Router();

  router.get('/', async (_req, res) => {
    const batches = await prisma.batch.findMany({ orderBy: { code: 'asc' } });
    res.json(batches.map(toBatchDto));
  });

  return router;
}
