import express, { type Express } from 'express';
import helmet from 'helmet';
import { pinoHttp } from 'pino-http';
import type { DefectClassifier } from './ai/index.js';
import type { PrismaClient } from './db/client.js';
import { authenticate } from './http/auth.js';
import { errorHandler, notFoundHandler } from './http/error-handler.js';
import { webAppRouter } from './http/web-app.js';
import { httpLogSerializers, type Logger } from './lib/logger.js';
import { batchesRouter } from './modules/batches/batches.routes.js';
import { dashboardRouter } from './modules/dashboard/dashboard.routes.js';
import { DashboardService } from './modules/dashboard/dashboard.service.js';
import { healthRouter } from './modules/health/health.routes.js';
import { inspectionsRouter } from './modules/inspections/inspections.routes.js';
import { InspectionsService } from './modules/inspections/inspections.service.js';
import {
  createPredictionRateLimiter,
  prismaRecentPredictionCounter,
  type PredictionRateLimiter,
} from './modules/predictions/prediction-rate-limit.js';
import { predictionsRouter } from './modules/predictions/predictions.routes.js';
import { PredictionsService } from './modules/predictions/predictions.service.js';
import { usersRouter } from './modules/users/users.routes.js';
import type { StorageService } from './storage/storage.js';

export interface AppDeps {
  prisma: PrismaClient;
  logger: Logger;
  classifier: DefectClassifier;
  storage: StorageService;
  /** Per-user cap on AI calls per hour, enforced by the default (Postgres) limiter. */
  predictionsPerHour: number;
  /** Replaces the default limiter, e.g. in tests. */
  predictionRateLimiter?: PredictionRateLimiter;
  /** Built web app to serve (production). Omitted in dev, where Vite serves it. */
  webDistDir?: string;
  /** Express "trust proxy" setting, e.g. "loopback" behind a local Nginx. */
  trustProxy?: string;
}

/** Builds the Express app from its dependencies, so tests can inject fakes (e.g. the AI). */
export function createApp(deps: AppDeps): Express {
  const { prisma, logger } = deps;
  const predictions = new PredictionsService(prisma, deps.classifier, deps.storage);
  const rateLimiter =
    deps.predictionRateLimiter ??
    createPredictionRateLimiter(prismaRecentPredictionCounter(prisma), deps.predictionsPerHour);

  const app = express();
  app.disable('x-powered-by');
  if (deps.trustProxy) app.set('trust proxy', deps.trustProxy);
  app.use(
    helmet({
      contentSecurityPolicy: {
        // Photo previews and the authenticated thumbnails are blob: URLs.
        directives: { 'img-src': ["'self'", 'data:', 'blob:'] },
      },
    }),
  );
  app.use(pinoHttp({ logger, serializers: httpLogSerializers }));
  app.use(express.json({ limit: '100kb' }));

  // Public
  app.use('/api/health', healthRouter(prisma));
  app.use('/api/users', usersRouter(prisma));

  // Everything below requires a known user
  app.use('/api', authenticate(prisma));
  app.use('/api/batches', batchesRouter(prisma));
  app.use('/api/predictions', predictionsRouter(predictions, rateLimiter));

  app.use('/api/inspections', inspectionsRouter(new InspectionsService(prisma)));
  app.use('/api/dashboard', dashboardRouter(new DashboardService(prisma)));

  if (deps.webDistDir) app.use(webAppRouter(deps.webDistDir));

  app.use(notFoundHandler);
  app.use(errorHandler(logger));
  return app;
}
