import { pino } from 'pino';

export const logger = pino({
  level: process.env.LOG_LEVEL ?? (process.env.NODE_ENV === 'test' ? 'silent' : 'info'),
  // Never log credentials. Request logs use an allowlist (see httpLogSerializers), so headers
  // never get there; this redact list is a second line of defence.
  redact: [
    'req.headers.authorization',
    'req.headers.cookie',
    'req.headers["x-user-id"]',
    'res.headers["set-cookie"]',
    '*.apiKey',
    '*.GEMINI_API_KEY',
  ],
});

/**
 * Request/response log shape: an allowlist, not a blocklist. Headers (cookies, auth, the
 * user id) are left out entirely, so a new sensitive header can't leak by accident.
 */
export const httpLogSerializers = {
  req: (req: { id?: unknown; method?: string; url?: string }) => ({
    id: req.id,
    method: req.method,
    url: req.url,
  }),
  res: (res: { statusCode?: number }) => ({ statusCode: res.statusCode }),
};

export type Logger = typeof logger;
