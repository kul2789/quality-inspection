import { pino } from 'pino';

export const logger = pino({
  level: process.env.LOG_LEVEL ?? (process.env.NODE_ENV === 'test' ? 'silent' : 'info'),
  // Never log credentials or the demo auth header.
  redact: ['req.headers.authorization', 'req.headers["x-user-id"]', '*.apiKey', '*.GEMINI_API_KEY'],
});

export type Logger = typeof logger;
