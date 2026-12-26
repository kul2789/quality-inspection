import type { AiVsFinalCell, DashboardDto, RejectingDefectType } from '@qi/shared';

/** Raw counts from the DB; all KPI math happens in `computeKpis`, so it can be unit-tested. */
export interface InspectionCounts {
  total: number;
  passed: number;
  /** Inspections with an AI suggestion that the engineer kept (was_overridden = false). */
  accepted: number;
  /** Inspections that had an AI suggestion at all (was_overridden IS NOT NULL). */
  aiEvaluated: number;
  byDefectType: Record<RejectingDefectType, number>;
  aiVsFinal: AiVsFinalCell[];
}

/**
 * Dashboard KPI rules:
 * - Passed   = final defect type is NO_DEFECT; Rejected = everything else.
 * - Defect rate = Rejected ÷ Total inspected.
 * - AI acceptance rate = accepted ÷ inspections that had an AI suggestion. Inspections where
 *   the AI failed had nothing to accept, so they're left out of this denominator (they still
 *   count for the defect rate). With no AI failures this is exactly "was_overridden is false
 *   over all inspections", as in the brief.
 * - A rate with a zero denominator is null ("no data"), never 0% or NaN.
 */
export function computeKpis(counts: InspectionCounts, batchId: string | null): DashboardDto {
  const rejected = counts.total - counts.passed;
  return {
    batchId,
    total: counts.total,
    passed: counts.passed,
    rejected,
    defectRate: ratio(rejected, counts.total),
    aiAcceptanceRate: ratio(counts.accepted, counts.aiEvaluated),
    aiAcceptedCount: counts.accepted,
    aiEvaluatedCount: counts.aiEvaluated,
    byDefectType: counts.byDefectType,
    aiVsFinal: counts.aiVsFinal,
  };
}

function ratio(numerator: number, denominator: number): number | null {
  return denominator === 0 ? null : numerator / denominator;
}
