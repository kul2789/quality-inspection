import type { PrismaClient } from '../../db/client.js';
import { AppError } from '../../http/errors.js';

/** Resolves when the user may make another AI call, rejects with a 429 AppError when not. */
export type PredictionRateLimiter = (userId: string) => Promise<void>;

/** How many AI calls the user made in the last hour. */
export type RecentPredictionCounter = (userId: string) => Promise<number>;

export const rateLimited = () =>
  new AppError(429, 'RATE_LIMITED', 'Too many uploads, please try again later');

/**
 * The limit check itself, separate from the database so it can be unit tested.
 * Not atomic: two concurrent requests can both see count = limit - 1 and both pass,
 * so a user can go slightly over the limit. That's acceptable for protecting a quota.
 */
export function createPredictionRateLimiter(
  countRecent: RecentPredictionCounter,
  limitPerHour: number,
): PredictionRateLimiter {
  return async (userId) => {
    const count = await countRecent(userId);
    if (count >= limitPerHour) throw rateLimited();
  };
}

/**
 * Counts the user's ai_predictions rows from the last hour. Every AI attempt writes one
 * row (failures included), so the table already is the call log and no extra table is
 * needed. The window uses the database clock, the same one that sets created_at.
 * Served by the (created_by, created_at DESC) index.
 */
export function prismaRecentPredictionCounter(prisma: PrismaClient): RecentPredictionCounter {
  return async (userId) => {
    const [row] = await prisma.$queryRaw<[{ count: number }]>`
      SELECT count(*)::int AS count
      FROM ai_predictions
      WHERE created_by = ${userId}::uuid
        AND created_at > now() - interval '1 hour'`;
    return row.count;
  };
}
