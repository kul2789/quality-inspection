import { z } from 'zod';

/**
 * The fixed defect taxonomy from the brief: four defects plus "no defect".
 * This single list drives AI output parsing, API validation, the DB enum and the UI.
 */
export const DEFECT_TYPES = [
  'SCRATCH',
  'DENT',
  'PAINT_ISSUE',
  'MISSING_COMPONENT',
  'NO_DEFECT',
] as const;

export const DefectTypeSchema = z.enum(DEFECT_TYPES);
export type DefectType = z.infer<typeof DefectTypeSchema>;

/** Defect types that make a unit "Rejected" (everything except NO_DEFECT). */
export const REJECTING_DEFECT_TYPES = DEFECT_TYPES.filter(
  (t): t is Exclude<DefectType, 'NO_DEFECT'> => t !== 'NO_DEFECT',
);
export type RejectingDefectType = (typeof REJECTING_DEFECT_TYPES)[number];

export const DEFECT_TYPE_LABELS: Record<DefectType, string> = {
  SCRATCH: 'Scratch',
  DENT: 'Dent',
  PAINT_ISSUE: 'Paint Issue',
  MISSING_COMPONENT: 'Missing Component',
  NO_DEFECT: 'No Defect',
};

export const ROLES = ['QUALITY_ENGINEER', 'SUPERVISOR'] as const;
export const RoleSchema = z.enum(ROLES);
export type Role = z.infer<typeof RoleSchema>;

export const ROLE_LABELS: Record<Role, string> = {
  QUALITY_ENGINEER: 'Quality Engineer',
  SUPERVISOR: 'Production Supervisor',
};

/**
 * Outcome of one AI call.
 * - success: output parsed and matched the taxonomy
 * - invalid_output: the model answered, but the answer could not be trusted (bad JSON, unknown category, ...)
 * - error: the call itself failed (network, timeout, auth, quota)
 */
export const PREDICTION_STATUSES = ['success', 'invalid_output', 'error'] as const;
export const PredictionStatusSchema = z.enum(PREDICTION_STATUSES);
export type PredictionStatus = z.infer<typeof PredictionStatusSchema>;
