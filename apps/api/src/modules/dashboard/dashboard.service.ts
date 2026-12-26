import { DefectTypeSchema, type DashboardDto } from '@qi/shared';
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
const AiVsFinalRowSchema = z.object({
  ai_suggested: DefectTypeSchema,
  final: DefectTypeSchema,
  count,
});

export class DashboardService {
  constructor(private readonly prisma: PrismaClient) {}

  async get(batchId: string | undefined): Promise<DashboardDto> {
    const batchFilter = batchId ? Prisma.sql`AND batch_id = ${batchId}::uuid` : Prisma.empty;

    // Both queries read the same snapshot, so the matrix always adds up to the KPIs.
    const [countRows, matrixRows] = await this.prisma.$transaction(
      [
        this.prisma.$queryRaw<unknown[]>`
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
          WHERE TRUE ${batchFilter}
        `,
        this.prisma.$queryRaw<unknown[]>`
          SELECT ai_suggested_defect_type::text AS ai_suggested,
                 final_defect_type::text        AS final,
                 COUNT(*)::int                  AS count
          FROM inspections
          WHERE ai_suggested_defect_type IS NOT NULL ${batchFilter}
          GROUP BY ai_suggested_defect_type, final_defect_type
          -- enum order = taxonomy order (Scratch, Dent, Paint, Missing, No Defect)
          ORDER BY ai_suggested_defect_type, final_defect_type
        `,
      ],
      { isolationLevel: Prisma.TransactionIsolationLevel.RepeatableRead },
    );

    // Raw SQL is untyped; validate instead of casting.
    const c = CountsRowSchema.parse(countRows[0]);
    const matrix = z.array(AiVsFinalRowSchema).parse(matrixRows);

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
        aiVsFinal: matrix.map((r) => ({
          aiSuggested: r.ai_suggested,
          final: r.final,
          count: r.count,
        })),
      },
      batchId ?? null,
    );
  }
}
