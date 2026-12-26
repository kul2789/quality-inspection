import { MAX_IMAGE_BYTES } from '@qi/shared';
import { afterAll, beforeEach, describe, expect, it } from 'vitest';
import {
  createTestContext,
  ENGINEER,
  JPEG_HEADER,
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

describe('rate limiting', () => {
  it('caps AI calls per user per hour', async () => {
    const limited = createTestContext({ predictionsPerHour: 2 });
    const send = () =>
      limited.as(ENGINEER).post('/api/predictions').attach('image', PNG_1PX, 'dent.png');

    expect((await send()).status).toBe(201);
    expect((await send()).status).toBe(201);
    const third = await send();
    expect(third.status).toBe(429);
    expect(third.body.error.code).toBe('RATE_LIMITED');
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
