import { describe, expect, it } from 'vitest';
import { computeKpis, type InspectionCounts } from './kpis.js';

const zeroBreakdown = { SCRATCH: 0, DENT: 0, PAINT_ISSUE: 0, MISSING_COMPONENT: 0 };

describe('computeKpis', () => {
  it("reproduces the brief's worked example", () => {
    // 10 inspections, 6 No Defect, 4 defects (Scratch 1, Dent 2, Paint 1); AI accepted 8, overridden 2.
    const counts: InspectionCounts = {
      total: 10,
      passed: 6,
      accepted: 8,
      aiEvaluated: 10,
      byDefectType: { SCRATCH: 1, DENT: 2, PAINT_ISSUE: 1, MISSING_COMPONENT: 0 },
      aiVsFinal: [{ aiSuggested: 'DENT', final: 'PAINT_ISSUE', count: 1 }],
    };
    expect(computeKpis(counts, null)).toEqual({
      batchId: null,
      total: 10,
      passed: 6,
      rejected: 4,
      defectRate: 0.4,
      aiAcceptanceRate: 0.8,
      aiAcceptedCount: 8,
      aiEvaluatedCount: 10,
      byDefectType: { SCRATCH: 1, DENT: 2, PAINT_ISSUE: 1, MISSING_COMPONENT: 0 },
      aiVsFinal: [{ aiSuggested: 'DENT', final: 'PAINT_ISSUE', count: 1 }],
    });
  });

  it('uses total inspected (not passed) as the defect-rate denominator', () => {
    const kpis = computeKpis(
      {
        total: 4,
        passed: 1,
        accepted: 4,
        aiEvaluated: 4,
        byDefectType: zeroBreakdown,
        aiVsFinal: [],
      },
      null,
    );
    expect(kpis.defectRate).toBe(0.75);
  });

  it('leaves AI-failed inspections out of the acceptance rate, but not the defect rate', () => {
    // 10 inspections, 2 of them without an AI suggestion; of the 8 suggestions, 6 accepted.
    const kpis = computeKpis(
      {
        total: 10,
        passed: 5,
        accepted: 6,
        aiEvaluated: 8,
        byDefectType: zeroBreakdown,
        aiVsFinal: [],
      },
      null,
    );
    expect(kpis.defectRate).toBe(0.5);
    expect(kpis.aiAcceptanceRate).toBe(0.75);
    expect(kpis.aiEvaluatedCount).toBe(8);
  });

  it('returns null rates when there is nothing to divide by', () => {
    const empty = computeKpis(
      {
        total: 0,
        passed: 0,
        accepted: 0,
        aiEvaluated: 0,
        byDefectType: zeroBreakdown,
        aiVsFinal: [],
      },
      'batch-1',
    );
    expect(empty).toMatchObject({
      batchId: 'batch-1',
      total: 0,
      rejected: 0,
      defectRate: null,
      aiAcceptanceRate: null,
    });

    const allAiFailed = computeKpis(
      {
        total: 3,
        passed: 3,
        accepted: 0,
        aiEvaluated: 0,
        byDefectType: zeroBreakdown,
        aiVsFinal: [],
      },
      null,
    );
    expect(allAiFailed.defectRate).toBe(0);
    expect(allAiFailed.aiAcceptanceRate).toBeNull();
  });

  it('handles all-accepted and all-overridden', () => {
    const all = (accepted: number) =>
      computeKpis(
        {
          total: 5,
          passed: 5,
          accepted,
          aiEvaluated: 5,
          byDefectType: zeroBreakdown,
          aiVsFinal: [],
        },
        null,
      ).aiAcceptanceRate;
    expect(all(5)).toBe(1);
    expect(all(0)).toBe(0);
  });
});
