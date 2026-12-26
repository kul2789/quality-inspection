import type { DashboardDto } from '@qi/shared';
import { z } from 'zod';
import type { PrismaClient } from '../../db/client.js';
import { Prisma } from '../../generated/prisma/client.js';
import { computeKpis } from './kpis.js';

const count = z.number().int().nonnegative();
const CountsRowSchema = z.object({
  total: count,
  passed: count,
  accepted: count,
  ai_evaluated: count,
  scratch: count,
  dent: count,
  paint_issue: count,
  missing_component: count,
});

export class DashboardService {
  constructor(private readonly prisma: PrismaClient) {}

  /** All counts in one pass over the table, so the numbers are consistent with each other. */
  async get(batchId: string | undefined): Promise<DashboardDto> {
    const where = batchId ? Prisma.sql`WHERE batch_id = ${batchId}::uuid` : Prisma.empty;
    const rows = await this.prisma.$queryRaw<unknown[]>`
      SELECT
        COUNT(*)::int                                                         AS total,
        COUNT(*) FILTER (WHERE final_defect_type = 'NO_DEFECT')::int          AS passed,
        COUNT(*) FILTER (WHERE was_overridden = false)::int                   AS accepted,
        COUNT(*) FILTER (WHERE was_overridden IS NOT NULL)::int               AS ai_evaluated,
        COUNT(*) FILTER (WHERE final_defect_type = 'SCRATCH')::int            AS scratch,
        COUNT(*) FILTER (WHERE final_defect_type = 'DENT')::int               AS dent,
        COUNT(*) FILTER (WHERE final_defect_type = 'PAINT_ISSUE')::int        AS paint_issue,
        COUNT(*) FILTER (WHERE final_defect_type = 'MISSING_COMPONENT')::int  AS missing_component
      FROM inspections
      ${where}
    `;
    // Raw SQL is untyped; validate instead of casting.
    const c = CountsRowSchema.parse(rows[0]);

    return computeKpis(
      {
        total: c.total,
        passed: c.passed,
        accepted: c.accepted,
        aiEvaluated: c.ai_evaluated,
        byDefectType: {
          SCRATCH: c.scratch,
          DENT: c.dent,
          PAINT_ISSUE: c.paint_issue,
          MISSING_COMPONENT: c.missing_component,
        },
      },
      batchId ?? null,
    );
  }
}
