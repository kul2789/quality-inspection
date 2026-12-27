import { PrismaPg } from '@prisma/adapter-pg';
import { PrismaClient } from '../generated/prisma/client.js';

export function createPrisma(databaseUrl: string): PrismaClient {
  return new PrismaClient({
    adapter: new PrismaPg({
      connectionString: databaseUrl,
      // The adapter sends timestamps without an offset, so Postgres reads them in the
      // session time zone. On a server not set to UTC (e.g. a local Postgres in IST) every
      // created_at would be off by the UTC offset, and comparisons with now() would break.
      options: '-c TimeZone=UTC',
    }),
  });
}

export type { PrismaClient };
