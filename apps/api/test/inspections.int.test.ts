import supertest from 'supertest';
import { afterAll, beforeEach, describe, expect, it } from 'vitest';
import {
  batchId,
  createPrediction,
  createTestContext,
  ENGINEER,
  OTHER_ENGINEER,
  resetDatabase,
  SUPERVISOR,
} from './helpers.js';

const ctx = createTestContext();
let batch: string;

beforeEach(async () => {
  await resetDatabase(ctx.prisma);
  ctx.storage.files.clear();
  batch = await batchId(ctx.prisma);
});
afterAll(() => ctx.prisma.$disconnect());

const save = (body: object, user: { id: string } = ENGINEER) =>
  ctx.as(user).post('/api/inspections').send(body);

describe('POST /api/inspections', () => {
  it('records an accepted AI suggestion (wasOverridden = false)', async () => {
    const prediction = await createPrediction(ctx, 'dent.png');
    const res = await save({
      predictionId: prediction.id,
      batchId: batch,
      finalDefectType: 'DENT',
    });

    expect(res.status).toBe(201);
    expect(res.body).toMatchObject({
      predictionId: prediction.id,
      batch: {
        id: batch,
        code: 'BATCH-001',
        productName: 'Steel Bracket — Model X200',
        productionLine: 'Line 3',
      },
      aiSuggestedDefectType: 'DENT',
      aiConfidence: 0.83,
      finalDefectType: 'DENT',
      wasOverridden: false,
      comments: null,
      inspector: { id: ENGINEER.id, name: ENGINEER.name },
      imageUrl: `/api/predictions/${prediction.id}/image`,
    });
    expect(new Date(res.body.inspectedAt).toString()).not.toBe('Invalid Date');
  });

  it("records an override with both answers (the brief's Dent → Paint Issue example)", async () => {
    const prediction = await createPrediction(ctx, 'dent.png');
    const res = await save({
      predictionId: prediction.id,
      batchId: batch,
      finalDefectType: 'PAINT_ISSUE',
      comments: 'Discoloration near the mounting hole, not a dent',
    });

    expect(res.status).toBe(201);
    expect(res.body).toMatchObject({
      aiSuggestedDefectType: 'DENT',
      finalDefectType: 'PAINT_ISSUE',
      wasOverridden: true,
      comments: 'Discoloration near the mounting hole, not a dent',
    });

    // Both answers are real, queryable columns.
    const row = await ctx.prisma.inspection.findUniqueOrThrow({ where: { id: res.body.id } });
    expect(row).toMatchObject({
      aiSuggestedDefectType: 'DENT',
      finalDefectType: 'PAINT_ISSUE',
      wasOverridden: true,
    });
  });

  it.each(['ai-error.png', 'ai-invalid.png'])(
    'allows a manual classification when the AI failed (%s), with wasOverridden = null',
    async (filename) => {
      const prediction = await createPrediction(ctx, filename);
      const res = await save({
        predictionId: prediction.id,
        batchId: batch,
        finalDefectType: 'SCRATCH',
      });

      expect(res.status).toBe(201);
      expect(res.body).toMatchObject({
        aiSuggestedDefectType: null,
        aiConfidence: null,
        finalDefectType: 'SCRATCH',
        wasOverridden: null,
      });
    },
  );

  it('rejects a second save of the same prediction with 409', async () => {
    const prediction = await createPrediction(ctx, 'dent.png');
    const body = { predictionId: prediction.id, batchId: batch, finalDefectType: 'DENT' };

    expect((await save(body)).status).toBe(201);
    const second = await save({ ...body, finalDefectType: 'SCRATCH' });
    expect(second.status).toBe(409);
    expect(second.body.error.code).toBe('ALREADY_INSPECTED');
    expect(await ctx.prisma.inspection.count()).toBe(1);
  });

  it('handles a double-click race: exactly one of two concurrent saves wins', async () => {
    const prediction = await createPrediction(ctx, 'dent.png');
    const body = { predictionId: prediction.id, batchId: batch, finalDefectType: 'DENT' };

    const statuses = (await Promise.all([save(body), save(body)])).map((r) => r.status).sort();
    expect(statuses).toEqual([201, 409]);
  });

  describe('authorization', () => {
    it('rejects a Production Supervisor with 403, even with a valid body', async () => {
      const prediction = await createPrediction(ctx, 'dent.png');
      const res = await save(
        { predictionId: prediction.id, batchId: batch, finalDefectType: 'DENT' },
        SUPERVISOR,
      );

      expect(res.status).toBe(403);
      expect(res.body.error.code).toBe('FORBIDDEN');
      expect(await ctx.prisma.inspection.count()).toBe(0);
    });

    it("hides another engineer's prediction (404, not 403)", async () => {
      const prediction = await createPrediction(ctx, 'dent.png', ENGINEER);
      const res = await save(
        { predictionId: prediction.id, batchId: batch, finalDefectType: 'DENT' },
        OTHER_ENGINEER,
      );
      expect(res.status).toBe(404);
      expect(res.body.error.code).toBe('NOT_FOUND');
    });

    it('rejects an unauthenticated request with 401', async () => {
      const res = await supertest(ctx.app).post('/api/inspections').send({});
      expect(res.status).toBe(401);
    });
  });

  describe('validation', () => {
    it('never accepts wasOverridden from the client', async () => {
      const prediction = await createPrediction(ctx, 'dent.png');
      const res = await save({
        predictionId: prediction.id,
        batchId: batch,
        finalDefectType: 'PAINT_ISSUE',
        wasOverridden: false, // trying to fake an "accepted"
      });
      expect(res.status).toBe(400);
      expect(res.body.error.details).toEqual(
        expect.arrayContaining([
          expect.objectContaining({ message: expect.stringMatching(/wasOverridden/) }),
        ]),
      );
    });

    it('rejects a defect type outside the taxonomy', async () => {
      const prediction = await createPrediction(ctx, 'dent.png');
      const res = await save({
        predictionId: prediction.id,
        batchId: batch,
        finalDefectType: 'CRACK',
      });
      expect(res.status).toBe(400);
      expect(res.body.error.details[0].field).toBe('finalDefectType');
    });

    it('rejects an unknown batch', async () => {
      const prediction = await createPrediction(ctx, 'dent.png');
      const res = await save({
        predictionId: prediction.id,
        batchId: '00000000-0000-4000-8000-000000000000',
        finalDefectType: 'DENT',
      });
      expect(res.status).toBe(400);
      expect(res.body.error.details).toEqual([{ field: 'batchId', message: 'Unknown batch' }]);
    });

    it('returns 404 for an unknown prediction', async () => {
      const res = await save({
        predictionId: '00000000-0000-4000-8000-000000000000',
        batchId: batch,
        finalDefectType: 'DENT',
      });
      expect(res.status).toBe(404);
    });

    it('rejects comments over 1000 characters', async () => {
      const prediction = await createPrediction(ctx, 'dent.png');
      const res = await save({
        predictionId: prediction.id,
        batchId: batch,
        finalDefectType: 'DENT',
        comments: 'x'.repeat(1001),
      });
      expect(res.status).toBe(400);
    });

    it('rejects an oversized body with 400, not 500', async () => {
      const res = await save({ comments: 'x'.repeat(200_000) });
      expect(res.status).toBe(400);
      expect(res.body.error.message).toBe('Request body is too large');
    });

    it('rejects malformed JSON', async () => {
      const res = await ctx
        .as(ENGINEER)
        .post('/api/inspections')
        .set('Content-Type', 'application/json')
        .send('{"oops');
      expect(res.status).toBe(400);
      expect(res.body.error.code).toBe('VALIDATION_ERROR');
    });
  });
});

describe('GET /api/inspections', () => {
  async function inspect(filename: string, finalDefectType: string, batchCode = 'BATCH-001') {
    const prediction = await createPrediction(ctx, filename);
    const res = await save({
      predictionId: prediction.id,
      batchId: await batchId(ctx.prisma, batchCode),
      finalDefectType,
    });
    return res.body as { id: string };
  }

  it('lists newest first, for both roles', async () => {
    const first = await inspect('dent.png', 'DENT');
    const second = await inspect('scratch.png', 'SCRATCH');

    for (const user of [ENGINEER, SUPERVISOR]) {
      const res = await ctx.as(user).get('/api/inspections');
      expect(res.status).toBe(200);
      expect(res.body).toMatchObject({ page: 1, pageSize: 20, total: 2 });
      expect(res.body.items.map((i: { id: string }) => i.id)).toEqual([second.id, first.id]);
    }
  });

  it('filters by final defect type', async () => {
    await inspect('dent.png', 'DENT');
    await inspect('dent.png', 'PAINT_ISSUE'); // AI said dent, engineer said paint
    await inspect('clean.png', 'NO_DEFECT');

    const res = await ctx.as(SUPERVISOR).get('/api/inspections?defectType=PAINT_ISSUE');
    expect(res.body.total).toBe(1);
    expect(res.body.items[0]).toMatchObject({
      finalDefectType: 'PAINT_ISSUE',
      wasOverridden: true,
    });
  });

  it.each([
    ['accepted', 'DENT'],
    ['overridden', 'PAINT_ISSUE'],
    ['manual', 'SCRATCH'],
  ])('filters by AI result = %s', async (result, expectedFinal) => {
    await inspect('dent.png', 'DENT'); // accepted
    await inspect('dent.png', 'PAINT_ISSUE'); // overridden
    await inspect('ai-error.png', 'SCRATCH'); // manual

    const res = await ctx.as(SUPERVISOR).get(`/api/inspections?result=${result}`);
    expect(res.body.total).toBe(1);
    expect(res.body.items[0].finalDefectType).toBe(expectedFinal);
  });

  it('combines filters', async () => {
    await inspect('dent.png', 'PAINT_ISSUE');
    await inspect('scratch.png', 'DENT');
    await inspect('dent.png', 'DENT');

    const res = await ctx.as(ENGINEER).get('/api/inspections?result=overridden&defectType=DENT');
    expect(res.body.total).toBe(1);
    expect(res.body.items[0]).toMatchObject({
      aiSuggestedDefectType: 'SCRATCH',
      finalDefectType: 'DENT',
    });
  });

  it('filters by batch', async () => {
    await inspect('dent.png', 'DENT', 'BATCH-001');
    await inspect('dent.png', 'DENT', 'BATCH-002');

    const res = await ctx
      .as(ENGINEER)
      .get(`/api/inspections?batchId=${await batchId(ctx.prisma, 'BATCH-002')}`);
    expect(res.body.total).toBe(1);
    expect(res.body.items[0].batch.code).toBe('BATCH-002');
  });

  it('paginates', async () => {
    for (let i = 0; i < 5; i++) await inspect('dent.png', 'DENT');

    const page2 = await ctx.as(ENGINEER).get('/api/inspections?page=2&pageSize=2');
    expect(page2.body).toMatchObject({ page: 2, pageSize: 2, total: 5 });
    expect(page2.body.items).toHaveLength(2);

    const page3 = await ctx.as(ENGINEER).get('/api/inspections?page=3&pageSize=2');
    expect(page3.body.items).toHaveLength(1);
  });

  it('returns an empty page when there is nothing yet', async () => {
    const res = await ctx.as(ENGINEER).get('/api/inspections');
    expect(res.body).toEqual({ items: [], page: 1, pageSize: 20, total: 0 });
  });

  it.each([
    'defectType=CRACK',
    'batchId=nope',
    'pageSize=500',
    'page=0',
    'sort=asc',
    'result=maybe',
  ])('rejects an invalid query (%s)', async (qs) => {
    const res = await ctx.as(ENGINEER).get(`/api/inspections?${qs}`);
    expect(res.status).toBe(400);
    expect(res.body.error.code).toBe('VALIDATION_ERROR');
  });
});
