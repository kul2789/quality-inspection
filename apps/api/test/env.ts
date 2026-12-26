import { fileURLToPath } from 'node:url';
import { loadDotEnv } from '../src/config.js';

/** Loads apps/api/.env no matter which directory vitest was started from. */
export function loadTestEnv(): void {
  loadDotEnv(fileURLToPath(new URL('../.env', import.meta.url)));
}
