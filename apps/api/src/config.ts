import { existsSync } from 'node:fs';
import { z } from 'zod';

const ConfigSchema = z
  .object({
    NODE_ENV: z.enum(['development', 'test', 'production']).default('development'),
    PORT: z.coerce.number().int().positive().default(3000),
    // Interface to listen on. Use 127.0.0.1 behind a local reverse proxy.
    HOST: z.string().min(1).default('0.0.0.0'),
    // Built web app (apps/web/dist) to serve from the API in production. Unset in dev.
    WEB_DIST_DIR: z.string().min(1).optional(),
    // Express "trust proxy", e.g. "loopback" when Nginx runs on the same machine.
    TRUST_PROXY: z.string().min(1).optional(),
    DATABASE_URL: z.url(),
    // Where photos go: "local" (UPLOAD_DIR on disk) or "s3" (a private bucket).
    STORAGE_DRIVER: z.enum(['local', 's3']).default('local'),
    UPLOAD_DIR: z.string().min(1).default('./uploads'),
    S3_BUCKET: z.string().optional(),
    // Must end with "/" (or be empty) so keys stay under one folder.
    S3_PREFIX: z
      .string()
      .regex(/^([a-z0-9-]+\/)*$/, 'must be empty or end with "/"')
      .default('photos/'),
    AWS_REGION: z.string().optional(),
    AI_PROVIDER: z.enum(['mock', 'gemini']).default('mock'),
    GEMINI_API_KEY: z.string().optional(),
    // Pinned (not a "latest" alias) so behaviour doesn't change under us. See README for why.
    GEMINI_MODEL: z
      .string()
      .optional()
      .transform((m) => m || 'gemini-3.5-flash-lite'),
    AI_TIMEOUT_MS: z.coerce.number().int().positive().default(30_000),
    // Fake "thinking" time for the mock, so the loading state is visible in the UI.
    MOCK_AI_DELAY_MS: z.coerce.number().int().min(0).default(800),
    // Per-user cap on AI calls, to protect the provider quota.
    PREDICTIONS_PER_HOUR: z.coerce.number().int().positive().default(60),
  })
  .superRefine((cfg, ctx) => {
    if (cfg.STORAGE_DRIVER === 's3') {
      for (const key of ['S3_BUCKET', 'AWS_REGION'] as const) {
        if (!cfg[key]) {
          ctx.addIssue({
            code: 'custom',
            path: [key],
            message: 'is required when STORAGE_DRIVER=s3',
          });
        }
      }
    }
    if (cfg.AI_PROVIDER === 'gemini' && !cfg.GEMINI_API_KEY) {
      ctx.addIssue({
        code: 'custom',
        path: ['GEMINI_API_KEY'],
        message: 'is required when AI_PROVIDER=gemini',
      });
    }
  });

export type Config = z.infer<typeof ConfigSchema>;

/** Reads and validates env once at startup. Fails fast with a readable message. */
export function loadConfig(env: NodeJS.ProcessEnv = process.env): Config {
  const result = ConfigSchema.safeParse(env);
  if (!result.success) {
    const problems = result.error.issues
      .map((i) => `  - ${i.path.join('.') || '(root)'}: ${i.message}`)
      .join('\n');
    throw new Error(`Invalid configuration:\n${problems}`);
  }
  return result.data;
}

/** Local dev convenience: load apps/api/.env if present. */
export function loadDotEnv(path = '.env'): void {
  if (existsSync(path)) process.loadEnvFile(path);
}
