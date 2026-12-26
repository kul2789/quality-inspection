import { USER_ID_HEADER } from '@qi/shared';
import type { Express } from 'express';
import supertest from 'supertest';
import { DefectClassifier } from '../src/ai/defect-classifier.js';
import { MockVisionModel } from '../src/ai/mock-model.js';
import { createApp, type AppDeps } from '../src/app.js';
import { createPrisma, type PrismaClient } from '../src/db/client.js';
import { SEED_USERS } from '../src/db/seed-data.js';
import { seed } from '../src/db/seed.js';
import { logger } from '../src/lib/logger.js';
import { MemoryStorageService } from '../src/storage/memory-storage.js';
import { loadTestEnv } from './env.js';

loadTestEnv();

export const ENGINEER = SEED_USERS[0];
export const SUPERVISOR = SEED_USERS[1];
export const OTHER_ENGINEER = SEED_USERS[2];

export interface TestContext {
  app: Express;
  prisma: PrismaClient;
  storage: MemoryStorageService;
  /** supertest calls that act as the given user */
  as: (user: { id: string }) => ReturnType<typeof agentFor>;
}

function agentFor(app: Express, userId: string) {
  const request = supertest(app);
  return {
    get: (url: string) => request.get(url).set(USER_ID_HEADER, userId),
    post: (url: string) => request.post(url).set(USER_ID_HEADER, userId),
  };
}

let sharedPrisma: PrismaClient | undefined;

/** Real Postgres, mock AI (no delay), in-memory photo storage. Override any dependency. */
export function createTestContext(overrides: Partial<AppDeps> = {}): TestContext {
  sharedPrisma ??= createPrisma(process.env.TEST_DATABASE_URL!);
  const storage = new MemoryStorageService();
  const app = createApp({
    prisma: sharedPrisma,
    logger,
    classifier: new DefectClassifier(new MockVisionModel(0), {
      timeoutMs: 2000,
      logger,
      retries: 0,
    }),
    storage,
    predictionsPerHour: 1000,
    ...overrides,
  });
  return { app, prisma: sharedPrisma, storage, as: (user) => agentFor(app, user.id) };
}

/** Empties every table and re-seeds users + batches. */
export async function resetDatabase(prisma: PrismaClient): Promise<void> {
  await prisma.$executeRawUnsafe(
    'TRUNCATE TABLE inspections, ai_predictions, batches, users RESTART IDENTITY CASCADE',
  );
  await seed(prisma);
}

/** Smallest valid images, recognised by their magic bytes. */
export const PNG_1PX = Buffer.from(
  'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mNkYAAAAAYAAjCB0C8AAAAASUVORK5CYII=',
  'base64',
);
export const JPEG_HEADER = Buffer.from([
  0xff, 0xd8, 0xff, 0xe0, 0x00, 0x10, 0x4a, 0x46, 0x49, 0x46, 0x00, 0x01,
]);

/** Uploads a photo as `user` and returns the prediction. The mock AI answers from the filename. */
export async function createPrediction(
  ctx: TestContext,
  filename: string,
  user: { id: string } = SEED_USERS[0],
) {
  const res = await ctx.as(user).post('/api/predictions').attach('image', PNG_1PX, filename);
  if (res.status !== 201)
    throw new Error(`upload failed: ${res.status} ${JSON.stringify(res.body)}`);
  return res.body as { id: string; status: string; defectType: string | null };
}

export async function batchId(prisma: PrismaClient, code = 'BATCH-001'): Promise<string> {
  return (await prisma.batch.findUniqueOrThrow({ where: { code } })).id;
}
