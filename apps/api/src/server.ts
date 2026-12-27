import { createClassifier } from './ai/index.js';
import { createApp } from './app.js';
import { loadConfig, loadDotEnv } from './config.js';
import { createPrisma } from './db/client.js';
import { logger } from './lib/logger.js';
import { createStorage } from './storage/index.js';

loadDotEnv();
const config = loadConfig();
const prisma = createPrisma(config.DATABASE_URL);
const classifier = createClassifier(config, logger);

const app = createApp({
  prisma,
  logger,
  classifier,
  storage: createStorage(config),
  predictionsPerHour: config.PREDICTIONS_PER_HOUR,
  webDistDir: config.WEB_DIST_DIR,
  trustProxy: config.TRUST_PROXY,
});

const server = app.listen(config.PORT, config.HOST, () => {
  logger.info(
    {
      host: config.HOST,
      port: config.PORT,
      servesWeb: Boolean(config.WEB_DIST_DIR),
      aiProvider: config.AI_PROVIDER,
      storage: config.STORAGE_DRIVER,
      ...(config.AI_PROVIDER === 'gemini' ? { model: config.GEMINI_MODEL } : {}),
    },
    'API listening',
  );
});

async function shutdown(signal: string) {
  logger.info({ signal }, 'Shutting down');
  server.close();
  await prisma.$disconnect();
  process.exit(0);
}
process.on('SIGINT', () => void shutdown('SIGINT'));
process.on('SIGTERM', () => void shutdown('SIGTERM'));
