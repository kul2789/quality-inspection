import { CreateInspectionBodySchema, ListInspectionsQuerySchema } from '@qi/shared';
import { Router } from 'express';
import { currentUser, requireRole } from '../../http/auth.js';
import { parseOrThrow } from '../../http/validate.js';
import type { InspectionsService } from './inspections.service.js';

export function inspectionsRouter(service: InspectionsService): Router {
  const router = Router();

  router.post('/', requireRole('QUALITY_ENGINEER'), async (req, res) => {
    const body = parseOrThrow(CreateInspectionBodySchema, req.body);
    const inspection = await service.create(currentUser(req), body);
    res.status(201).json(inspection);
  });

  router.get('/', async (req, res) => {
    const query = parseOrThrow(ListInspectionsQuerySchema, req.query);
    res.json(await service.list(query));
  });

  return router;
}
