import { USER_ID_HEADER, type Role, type UserDto } from '@qi/shared';
import type { Request, RequestHandler } from 'express';
import { z } from 'zod';
import type { PrismaClient } from '../db/client.js';
import { forbidden, unauthenticated } from './errors.js';

declare module 'express-serve-static-core' {
  interface Request {
    user?: UserDto;
  }
}

/**
 * Lightweight demo auth: the client sends the acting user's id in a header.
 * The user is always loaded from the DB, so the role can't be spoofed by the client,
 * only which of the seeded users you are acting as.
 */
export function authenticate(prisma: PrismaClient): RequestHandler {
  return async (req, _res, next) => {
    const id = req.header(USER_ID_HEADER);
    if (!id || !z.uuid().safeParse(id).success) throw unauthenticated();

    const user = await prisma.user.findUnique({ where: { id } });
    if (!user) throw unauthenticated();

    req.user = { id: user.id, name: user.name, role: user.role };
    next();
  };
}

/** Server-side role check. Must run after `authenticate`. */
export function requireRole(...allowed: Role[]): RequestHandler {
  return (req, _res, next) => {
    const user = currentUser(req);
    if (!allowed.includes(user.role)) throw forbidden();
    next();
  };
}

export function currentUser(req: Request): UserDto {
  if (!req.user) throw unauthenticated();
  return req.user;
}
