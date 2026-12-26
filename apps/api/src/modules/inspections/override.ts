import type { DefectType } from '@qi/shared';

/**
 * The single rule for "was the AI overridden?", computed on the server only.
 * - No AI suggestion (the AI failed) → null: there was nothing to accept or override.
 * - Otherwise → true when the engineer's final call differs from the AI's.
 * The DB enforces the same rule with a CHECK constraint.
 */
export function deriveOverride(
  aiSuggested: DefectType | null,
  finalDefectType: DefectType,
): boolean | null {
  if (aiSuggested === null) return null;
  return aiSuggested !== finalDefectType;
}
