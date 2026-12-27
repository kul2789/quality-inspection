import { describe, expect, it, vi } from 'vitest';
import { AppError } from '../../http/errors.js';
import { createPredictionRateLimiter } from './prediction-rate-limit.js';

const USER = '00000000-0000-4000-8000-000000000001';

describe('createPredictionRateLimiter', () => {
  it('lets the call through while the user is under the limit', async () => {
    const limiter = createPredictionRateLimiter(async () => 59, 60);
    await expect(limiter(USER)).resolves.toBeUndefined();
  });

  it.each([60, 61, 500])('rejects with 429 RATE_LIMITED when %i calls were made', async (count) => {
    const limiter = createPredictionRateLimiter(async () => count, 60);
    const err = await limiter(USER).catch((e: unknown) => e);

    expect(err).toBeInstanceOf(AppError);
    expect(err).toMatchObject({ status: 429, code: 'RATE_LIMITED' });
  });

  it('counts calls for the requesting user only', async () => {
    const countRecent = vi.fn(async () => 0);
    await createPredictionRateLimiter(countRecent, 60)(USER);
    expect(countRecent).toHaveBeenCalledExactlyOnceWith(USER);
  });

  it('lets a database error through instead of treating it as "allowed"', async () => {
    const limiter = createPredictionRateLimiter(async () => {
      throw new Error('db down');
    }, 60);
    await expect(limiter(USER)).rejects.toThrow('db down');
  });
});
