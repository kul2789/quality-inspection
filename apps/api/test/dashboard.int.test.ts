import { afterAll, beforeEach, describe, expect, it } from 'vitest';
import {
  batchId,
  createPrediction,
  createTestContext,
  ENGINEER,
  resetDatabase,
  SUPERVISOR,
} from './helpers.js';

const ctx = createTestContext();

beforeEach(async () => {
  await resetDatabase(ctx.prisma);
  ctx.storage.files.clear();
});
afterAll(() => ctx.prisma.$disconnect());

/** Runs the real two-step flow: upload (mock AI answers from the filename), then save. */
async function inspect(aiFilename: string, finalDefectType: string, batchCode = 'BATCH-001') {
  const prediction = await createPrediction(ctx, aiFilename);
  const res = await ctx
    .as(ENGINEER)
    .post('/api/inspections')
    .send({
      predictionId: prediction.id,
      batchId: await batchId(ctx.prisma, batchCode),
      finalDefectType,
    });
  expect(res.status).toBe(201);
}

describe('GET /api/dashboard', () => {
  it("reproduces the brief's worked example end to end", async () => {
    // 6 No Defect: AI right on 5, AI said "dent" on 1 (overridden)
    for (let i = 0; i < 5; i++) await inspect('clean.png', 'NO_DEFECT');
    await inspect('dent.png', 'NO_DEFECT');
    // 4 defects: Scratch 1, Dent 2, Paint 1. AI right on 3, wrong on the paint one.
    await inspect('scratch.png', 'SCRATCH');
    await inspect('dent.png', 'DENT');
    await inspect('dent.png', 'DENT');
    await inspect('dent.png', 'PAINT_ISSUE');

    const res = await ctx.as(SUPERVISOR).get('/api/dashboard');

    expect(res.status).toBe(200);
    expect(res.body).toEqual({
      batchId: null,
      total: 10,
      passed: 6,
      rejected: 4,
      defectRate: 0.4,
      aiAcceptanceRate: 0.8,
      aiAcceptedCount: 8,
      aiEvaluatedCount: 10,
      byDefectType: { SCRATCH: 1, DENT: 2, PAINT_ISSUE: 1, MISSING_COMPONENT: 0 },
      aiVsFinal: [
        { aiSuggested: 'SCRATCH', final: 'SCRATCH', count: 1 },
        { aiSuggested: 'DENT', final: 'DENT', count: 2 },
        { aiSuggested: 'DENT', final: 'PAINT_ISSUE', count: 1 },
        { aiSuggested: 'DENT', final: 'NO_DEFECT', count: 1 },
        { aiSuggested: 'NO_DEFECT', final: 'NO_DEFECT', count: 5 },
      ],
    });
  });

  it('the AI-vs-final matrix leaves out AI failures and adds up to the AI-evaluated count', async () => {
    await inspect('dent.png', 'DENT');
    await inspect('dent.png', 'SCRATCH');
    await inspect('ai-error.png', 'SCRATCH');

    const res = await ctx.as(ENGINEER).get('/api/dashboard');
    const cells: { count: number }[] = res.body.aiVsFinal;
    expect(cells.reduce((sum, c) => sum + c.count, 0)).toBe(res.body.aiEvaluatedCount);
    expect(res.body.aiVsFinal).toEqual(
      expect.arrayContaining([{ aiSuggested: 'DENT', final: 'SCRATCH', count: 1 }]),
    );
  });

  it('excludes AI-failed inspections from the acceptance rate only', async () => {
    await inspect('dent.png', 'DENT'); // accepted
    await inspect('dent.png', 'SCRATCH'); // overridden
    await inspect('ai-error.png', 'NO_DEFECT'); // no AI suggestion

    const res = await ctx.as(ENGINEER).get('/api/dashboard');
    expect(res.body).toMatchObject({
      total: 3,
      rejected: 2,
      aiEvaluatedCount: 2,
      aiAcceptanceRate: 0.5,
    });
    expect(res.body.defectRate).toBeCloseTo(2 / 3);
  });

  it('scopes to a batch', async () => {
    await inspect('dent.png', 'DENT', 'BATCH-001');
    await inspect('clean.png', 'NO_DEFECT', 'BATCH-002');
    await inspect('clean.png', 'NO_DEFECT', 'BATCH-002');

    const b2 = await batchId(ctx.prisma, 'BATCH-002');
    const res = await ctx.as(ENGINEER).get(`/api/dashboard?batchId=${b2}`);
    expect(res.body).toMatchObject({
      batchId: b2,
      total: 2,
      passed: 2,
      rejected: 0,
      defectRate: 0,
    });
  });

  it('returns nulls, not 0% or NaN, when there is no data', async () => {
    const res = await ctx.as(ENGINEER).get('/api/dashboard');
    expect(res.body).toMatchObject({ total: 0, defectRate: null, aiAcceptanceRate: null });
    expect(res.body.byDefectType).toEqual({
      SCRATCH: 0,
      DENT: 0,
      PAINT_ISSUE: 0,
      MISSING_COMPONENT: 0,
    });
  });

  it('rejects an invalid batch id', async () => {
    expect((await ctx.as(ENGINEER).get('/api/dashboard?batchId=abc')).status).toBe(400);
  });
});

describe('demo seed data', () => {
  it("matches the brief's worked example", async () => {
    const { seedDemoInspections } = await import('../src/db/demo-inspections.js');
    const { fileURLToPath } = await import('node:url');
    const samples = fileURLToPath(new URL('../../../samples', import.meta.url));

    expect(await seedDemoInspections(ctx.prisma, ctx.storage, samples)).toBe(10);
    // Never added twice.
    expect(await seedDemoInspections(ctx.prisma, ctx.storage, samples)).toBe(0);

    const res = await ctx.as(ENGINEER).get('/api/dashboard');
    expect(res.body).toMatchObject({
      total: 10,
      passed: 6,
      rejected: 4,
      defectRate: 0.4,
      aiAcceptanceRate: 0.8,
      byDefectType: { SCRATCH: 1, DENT: 2, PAINT_ISSUE: 1, MISSING_COMPONENT: 0 },
    });
  });
});
