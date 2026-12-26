import { existsSync } from 'node:fs';
import { loadConfig, loadDotEnv } from '../config.js';
import { logger } from '../lib/logger.js';
import { LocalStorageService } from '../storage/local-storage.js';
import { createPrisma, type PrismaClient } from './client.js';
import { seedDemoInspections } from './demo-inspections.js';
import { SEED_BATCHES, SEED_USERS } from './seed-data.js';

/** Users and batches. Idempotent: safe to run on every start. */
export async function seed(prisma: PrismaClient): Promise<void> {
  for (const user of SEED_USERS) {
    await prisma.user.upsert({ where: { id: user.id }, update: user, create: user });
  }
  for (const batch of SEED_BATCHES) {
    await prisma.batch.upsert({ where: { code: batch.code }, update: batch, create: batch });
  }
}

// Run directly: `npm run db:seed`. Also adds demo inspections to an empty database.
if (import.meta.url === `file://${process.argv[1]}`) {
  loadDotEnv();
  const config = loadConfig();
  const prisma = createPrisma(config.DATABASE_URL);
  const samplesDir = process.env.SAMPLES_DIR ?? '../../samples';

  (async () => {
    await seed(prisma);
    if (process.env.SEED_DEMO_DATA !== 'false' && existsSync(samplesDir)) {
      const added = await seedDemoInspections(
        prisma,
        new LocalStorageService(config.UPLOAD_DIR),
        samplesDir,
      );
      logger.info({ added }, 'Demo inspections');
    }
    logger.info('Seed complete');
  })()
    .catch((err: unknown) => {
      logger.error({ err }, 'Seed failed');
      process.exitCode = 1;
    })
    .finally(() => void prisma.$disconnect());
}
