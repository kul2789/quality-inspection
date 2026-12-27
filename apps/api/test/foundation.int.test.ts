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

describe('database timestamps', () => {
  // Regression: without a UTC session, a non-UTC Postgres (e.g. IST) stored every
  // Prisma-written timestamp shifted by the UTC offset, which broke the rate limit.
  it('stores created_at in the same clock as now(), whatever the server time zone', async () => {
    const row = await ctx.prisma.aiPrediction.create({
      data: {
        imageRef: 'tz-check',
        provider: 'mock',
        model: 'mock-v1',
        status: 'error',
        latencyMs: 1,
        createdById: ENGINEER.id,
      },
    });
    const [db] = await ctx.prisma.$queryRaw<[{ tz: string; driftSeconds: number }]>`
      SELECT current_setting('TimeZone') AS tz,
             abs(extract(epoch FROM now() - created_at))::int AS "driftSeconds"
      FROM ai_predictions WHERE id = ${row.id}::uuid`;

    expect(db.tz).toBe('UTC');
    expect(db.driftSeconds).toBeLessThan(5);
  });
});

describe('security headers', () => {
  it("allows blob: images (photo previews) and nothing else outside 'self'", async () => {
    const res = await supertest(ctx.app).get('/api/health');
    const csp = res.headers['content-security-policy'] as string;
    expect(csp).toContain("img-src 'self' data: blob:");
    expect(csp).toContain("default-src 'self'");
    expect(csp).toContain("script-src 'self'");
  });
});

describe('serving the built web app (production)', () => {
  it('serves index.html for client routes while /api keeps working', async () => {
    const { mkdtemp, mkdir, writeFile, rm } = await import('node:fs/promises');
    const { tmpdir } = await import('node:os');
    const { join } = await import('node:path');
    const dir = await mkdtemp(join(tmpdir(), 'qi-dist-'));
    await mkdir(join(dir, 'assets'));
    await writeFile(join(dir, 'index.html'), '<div id="root"></div>');
    try {
      const web = createTestContext({ webDistDir: dir });
      const page = await supertest(web.app).get('/dashboard');
      expect(page.status).toBe(200);
      expect(page.text).toContain('id="root"');

      const users = await supertest(web.app).get('/api/users');
      expect(users.status).toBe(200);
      expect(Array.isArray(users.body)).toBe(true);

      // /api routes still require a user; the web fallback never swallows them.
      expect((await supertest(web.app).get('/api/batches')).status).toBe(401);
    } finally {
      await rm(dir, { recursive: true, force: true });
    }
  });
});
