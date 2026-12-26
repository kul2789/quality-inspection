import type { UserDto } from '@qi/shared';
import type { Request, Response } from 'express';
import { describe, expect, it, vi } from 'vitest';
import { requireRole } from './auth.js';
import type { AppError } from './errors.js';

const engineer: UserDto = { id: 'u1', name: 'Priya', role: 'QUALITY_ENGINEER' };
const supervisor: UserDto = { id: 'u2', name: 'Rahul', role: 'SUPERVISOR' };

function run(user: UserDto | undefined) {
  const next = vi.fn();
  const req = { user } as Request;
  try {
    requireRole('QUALITY_ENGINEER')(req, {} as Response, next);
    return { next, error: undefined };
  } catch (error) {
    return { next, error: error as AppError };
  }
}

describe('requireRole', () => {
  it('lets an allowed role through', () => {
    const { next, error } = run(engineer);
    expect(error).toBeUndefined();
    expect(next).toHaveBeenCalledOnce();
  });

  it('rejects a disallowed role with 403', () => {
    const { next, error } = run(supervisor);
    expect(next).not.toHaveBeenCalled();
    expect(error).toMatchObject({ status: 403, code: 'FORBIDDEN' });
  });

  it('rejects a missing user with 401', () => {
    const { error } = run(undefined);
    expect(error).toMatchObject({ status: 401, code: 'UNAUTHENTICATED' });
  });
});
