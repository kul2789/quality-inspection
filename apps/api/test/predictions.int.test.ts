import { MAX_IMAGE_BYTES } from '@qi/shared';
import { afterAll, beforeEach, describe, expect, it, vi } from 'vitest';
import { DefectClassifier } from '../src/ai/defect-classifier.js';
import { rateLimited } from '../src/modules/predictions/prediction-rate-limit.js';
import {
  createTestContext,
  ENGINEER,
  JPEG_HEADER,
  OTHER_ENGINEER,
  PNG_1PX,
  resetDatabase,
  SUPERVISOR,
} from './helpers.js';

const ctx = createTestContext();

beforeEach(async () => {
  await resetDatabase(ctx.prisma);
  ctx.storage.files.clear();
});
afterAll(() => ctx.prisma.$disconnect());

const upload = (filename: string, bytes: Buffer = PNG_1PX, user: { id: string } = ENGINEER) =>
  ctx.as(user).post('/api/predictions').attach('image', bytes, filename);

describe('POST /api/predictions', () => {
  it('stores the photo, classifies it and records the prediction', async () => {
    const res = await upload('dent-01.png');

    expect(res.status).toBe(201);
    expect(res.body).toMatchObject({
      status: 'success',
      defectType: 'DENT',
      confidence: 0.83,
      provider: 'mock',
      model: 'mock-v1',
      errorMessage: null,
      imageUrl: `/api/predictions/${res.body.id}/image`,
    });

    const row = await ctx.prisma.aiPrediction.findUniqueOrThrow({ where: { id: res.body.id } });
    expect(row).toMatchObject({
      status: 'success',
      parsedDefectType: 'DENT',
      createdById: ENGINEER.id,
      rawResponse: '{"defect_type":"DENT","confidence":0.83}',
    });
    expect(ctx.storage.files.has(row.imageRef)).toBe(true);
  });

  it('never exposes the raw model response or the stored image key', async () => {
    const res = await upload('dent.png');
    expect(res.body).not.toHaveProperty('rawResponse');
    expect(res.body).not.toHaveProperty('imageRef');
  });

  it('still returns 201 and records the attempt when the AI fails', async () => {
    const res = await upload('ai-error.png');

    expect(res.status).toBe(201);
    expect(res.body).toMatchObject({ status: 'error', defectType: null, confidence: null });
    expect(res.body.errorMessage).toMatch(/classify this unit manually/);

    const row = await ctx.prisma.aiPrediction.findUniqueOrThrow({ where: { id: res.body.id } });
    expect(row.status).toBe('error');
    expect(row.errorMessage).toMatch(/^unavailable:/);
  });

  it('records an unusable AI answer as invalid_output', async () => {
    const res = await upload('ai-invalid.png');
    expect(res.status).toBe(201);
    expect(res.body.status).toBe('invalid_output');

    const row = await ctx.prisma.aiPrediction.findUniqueOrThrow({ where: { id: res.body.id } });
    expect(row.rawResponse).toBe('Looks like it might be a crack, hard to say.');
  });

  it('accepts a JPEG', async () => {
    expect((await upload('scratch.jpg', JPEG_HEADER)).status).toBe(201);
  });

  describe('authorization', () => {
    it('rejects a Production Supervisor with 403 and makes no AI call', async () => {
      const res = await upload('dent.png', PNG_1PX, SUPERVISOR);
      expect(res.status).toBe(403);
      expect(res.body.error.code).toBe('FORBIDDEN');
      expect(await ctx.prisma.aiPrediction.count()).toBe(0);
    });

    it('rejects an unauthenticated request with 401', async () => {
      const { default: supertest } = await import('supertest');
      const res = await supertest(ctx.app)
        .post('/api/predictions')
        .attach('image', PNG_1PX, 'x.png');
      expect(res.status).toBe(401);
    });
  });

  describe('file validation', () => {
    it('rejects a request with no file', async () => {
      const res = await ctx.as(ENGINEER).post('/api/predictions');
      expect(res.status).toBe(400);
      expect(res.body.error).toMatchObject({
        code: 'INVALID_FILE',
        message: expect.stringMatching(/No image/),
      });
    });

    it('rejects a non-image renamed to .png (checks magic bytes, not the extension)', async () => {
      const res = await upload('dent.png', Buffer.from('#!/bin/sh\necho pwned'));
      expect(res.status).toBe(400);
      expect(res.body.error.code).toBe('INVALID_FILE');
      expect(await ctx.prisma.aiPrediction.count()).toBe(0);
      expect(ctx.storage.files.size).toBe(0);
    });

    it('rejects a file over the size limit', async () => {
      const big = Buffer.concat([PNG_1PX, Buffer.alloc(MAX_IMAGE_BYTES)]);
      const res = await upload('dent.png', big);
      expect(res.status).toBe(400);
      expect(res.body.error.message).toMatch(/5 MB or smaller/);
    });

    it('rejects a file sent under the wrong field name', async () => {
      const res = await ctx.as(ENGINEER).post('/api/predictions').attach('photo', PNG_1PX, 'x.png');
      expect(res.status).toBe(400);
      expect(res.body.error.code).toBe('INVALID_FILE');
    });
  });
});

describe('rate limiting (Postgres-backed, counts ai_predictions in the last hour)', () => {
  const LIMIT = 60;

  /** Inserts `count` predictions for `user`, `minutesAgo` in the past, without calling the AI. */
  const insertPredictions = (count: number, minutesAgo: number, user: { id: string } = ENGINEER) =>
    ctx.prisma.aiPrediction.createMany({
      data: Array.from({ length: count }, (_, i) => ({
        imageRef: `seeded-${minutesAgo}-${i}`,
        provider: 'mock',
        model: 'mock-v1',
        status: 'error' as const,
        latencyMs: 1,
        createdById: user.id,
        createdAt: new Date(Date.now() - minutesAgo * 60_000),
      })),
    });

  it('returns 429 on the 61st call in an hour, without calling the AI or storing the photo', async () => {
    const limited = createTestContext({ predictionsPerHour: LIMIT });
    const classify = vi.spyOn(DefectClassifier.prototype, 'classify');
    const send = () =>
      limited.as(ENGINEER).post('/api/predictions').attach('image', PNG_1PX, 'dent.png');

    for (let i = 1; i <= LIMIT; i++) {
      const res = await send();
      expect(res.status, `call ${i}`).toBe(201);
    }
    expect(classify).toHaveBeenCalledTimes(LIMIT);
    expect(limited.storage.files.size).toBe(LIMIT);

    const res = await send();
    expect(res.status).toBe(429);
    expect(res.body).toEqual({
      error: { code: 'RATE_LIMITED', message: 'Too many uploads, please try again later' },
    });
    expect(classify).toHaveBeenCalledTimes(LIMIT);
    expect(limited.storage.files.size).toBe(LIMIT);
    expect(await ctx.prisma.aiPrediction.count()).toBe(LIMIT);

    classify.mockRestore();
  });

  it('does not count calls older than one hour', async () => {
    const limited = createTestContext({ predictionsPerHour: LIMIT });
    await insertPredictions(LIMIT, 61);

    const res = await limited
      .as(ENGINEER)
      .post('/api/predictions')
      .attach('image', PNG_1PX, 'x.png');
    expect(res.status).toBe(201);
  });

  it('counts calls from just under an hour ago', async () => {
    const limited = createTestContext({ predictionsPerHour: LIMIT });
    await insertPredictions(LIMIT, 59);

    const res = await limited
      .as(ENGINEER)
      .post('/api/predictions')
      .attach('image', PNG_1PX, 'x.png');
    expect(res.status).toBe(429);
  });

  it("does not count another user's calls", async () => {
    const limited = createTestContext({ predictionsPerHour: LIMIT });
    await insertPredictions(LIMIT, 5, OTHER_ENGINEER);

    const res = await limited
      .as(ENGINEER)
      .post('/api/predictions')
      .attach('image', PNG_1PX, 'x.png');
    expect(res.status).toBe(201);
  });

  it('uses an injected limiter when createApp() is given one', async () => {
    const limiter = vi.fn(async () => {
      throw rateLimited();
    });
    const limited = createTestContext({ predictionRateLimiter: limiter });

    const res = await limited
      .as(ENGINEER)
      .post('/api/predictions')
      .attach('image', PNG_1PX, 'x.png');
    expect(res.status).toBe(429);
    expect(limiter).toHaveBeenCalledExactlyOnceWith(ENGINEER.id);
  });
});

describe('GET /api/predictions/:id/image', () => {
  it.each([ENGINEER, SUPERVISOR])('serves the photo to $name', async (user) => {
    const created = await upload('dent.png');
    const res = await ctx.as(user).get(created.body.imageUrl);

    expect(res.status).toBe(200);
    expect(res.headers['content-type']).toBe('image/png');
    expect(Buffer.compare(res.body as Buffer, PNG_1PX)).toBe(0);
  });

  it.each(['00000000-0000-4000-8000-000000000000', 'not-a-uuid'])(
    'returns 404 for %s',
    async (id) => {
      const res = await ctx.as(ENGINEER).get(`/api/predictions/${id}/image`);
      expect(res.status).toBe(404);
      expect(res.body.error.code).toBe('NOT_FOUND');
    },
  );
});
