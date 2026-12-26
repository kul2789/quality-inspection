import type { UserDto } from '@qi/shared';
import { Router } from 'express';
import type { PrismaClient } from '../../db/client.js';

/** Public: the web app needs the list before a user is selected. Only demo users exist. */
export function usersRouter(prisma: PrismaClient): Router {
  const router = Router();

  router.get('/', async (_req, res) => {
    const users = await prisma.user.findMany({ orderBy: { name: 'asc' } });
    const body: UserDto[] = users.map((u) => ({ id: u.id, name: u.name, role: u.role }));
    res.json(body);
  });

  return router;
}
