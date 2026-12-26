import { execSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import { loadTestEnv } from './env.js';

const apiDir = fileURLToPath(new URL('..', import.meta.url));

/** Brings the test database schema up to date once per run. */
export default function setup(): void {
  loadTestEnv();
  const url = process.env.TEST_DATABASE_URL;
  if (!url) {
    throw new Error('TEST_DATABASE_URL is not set (see apps/api/.env.example)');
  }
  try {
    execSync('npx prisma migrate deploy', {
      cwd: apiDir,
      stdio: 'pipe',
      env: { ...process.env, DATABASE_URL: url },
    });
  } catch (err) {
    const stderr = (err as { stderr?: Buffer }).stderr?.toString() ?? String(err);
    throw new Error(`Migrating the test database failed:\n${stderr}`, { cause: err });
  }
}
