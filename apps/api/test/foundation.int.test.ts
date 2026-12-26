import { USER_ID_HEADER } from '@qi/shared';
import supertest from 'supertest';
import { afterAll, beforeEach, describe, expect, it } from 'vitest';
import { createTestContext, ENGINEER, resetDatabase, SUPERVISOR } from './helpers.js';

const ctx = createTestContext();

beforeEach(() => resetDatabase(ctx.prisma));
afterAll(() => ctx.prisma.$disconnect());

describe('GET /api/health', () => {
  it('reports the DB as reachable', async () => {
    const res = await supertest(ctx.app).get('/api/health');
    expect(res.status).toBe(200);
    expect(res.body).toEqual({ status: 'ok', db: 'ok' });
  });
});

describe('GET /api/users', () => {
  it('is public and lists the seeded users', async () => {
    const res = await supertest(ctx.app).get('/api/users');
    expect(res.status).toBe(200);
    expect(res.body).toEqual(
      expect.arrayContaining([
        { id: ENGINEER.id, name: ENGINEER.name, role: 'QUALITY_ENGINEER' },
        { id: SUPERVISOR.id, name: SUPERVISOR.name, role: 'SUPERVISOR' },
      ]),
    );
  });
});

describe('authentication', () => {
  it('returns 401 without the user header', async () => {
    const res = await supertest(ctx.app).get('/api/batches');
    expect(res.status).toBe(401);
    expect(res.body.error.code).toBe('UNAUTHENTICATED');
  });

  it.each(['not-a-uuid', '11111111-1111-4111-8111-111111111111'])(
    'returns 401 for an unknown user id %s',
    async (id) => {
      const res = await supertest(ctx.app).get('/api/batches').set(USER_ID_HEADER, id);
      expect(res.status).toBe(401);
    },
  );
});

describe('GET /api/batches', () => {
  it.each([ENGINEER, SUPERVISOR])('lists batches for $role', async (user) => {
    const res = await ctx.as(user).get('/api/batches');
    expect(res.status).toBe(200);
    expect(res.body[0]).toMatchObject({
      code: 'BATCH-001',
      productName: 'Steel Bracket — Model X200',
      productionLine: 'Line 3',
    });
    expect(res.body).toHaveLength(3);
  });
});

describe('unknown routes', () => {
  it('return a 404 in the standard error format', async () => {
    const res = await ctx.as(ENGINEER).get('/api/nope');
    expect(res.status).toBe(404);
    expect(res.body).toEqual({ error: { code: 'NOT_FOUND', message: expect.any(String) } });
  });
});
