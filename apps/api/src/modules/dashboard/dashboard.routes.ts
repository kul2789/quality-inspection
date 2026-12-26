import { DashboardQuerySchema } from '@qi/shared';
import { Router } from 'express';
import { parseOrThrow } from '../../http/validate.js';
import type { DashboardService } from './dashboard.service.js';

export function dashboardRouter(service: DashboardService): Router {
  const router = Router();

  router.get('/', async (req, res) => {
    const { batchId } = parseOrThrow(DashboardQuerySchema, req.query);
    res.json(await service.get(batchId));
  });

  return router;
}
