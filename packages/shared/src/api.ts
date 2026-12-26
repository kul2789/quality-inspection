import { z } from 'zod';
import type { DefectType, PredictionStatus, RejectingDefectType, Role } from './domain.js';
import { DefectTypeSchema } from './domain.js';

/** Header that identifies the acting demo user (lightweight auth, see README). */
export const USER_ID_HEADER = 'X-User-Id';

export const MAX_COMMENT_LENGTH = 1000;
export const MAX_IMAGE_BYTES = 5 * 1024 * 1024;
export const ALLOWED_IMAGE_MIME_TYPES = ['image/jpeg', 'image/png', 'image/webp'] as const;
export const MAX_PAGE_SIZE = 100;

// ---------- Request schemas (validated on the server, reused by the web client) ----------

/**
 * Body of POST /api/inspections.
 * Strict: a client-sent `wasOverridden` (or any other unknown field) is rejected.
 * The server derives `wasOverridden` itself from the stored AI prediction.
 */
export const CreateInspectionBodySchema = z.strictObject({
  predictionId: z.uuid(),
  batchId: z.uuid(),
  finalDefectType: DefectTypeSchema,
  comments: z
    .string()
    .trim()
    .max(MAX_COMMENT_LENGTH)
    .optional()
    .transform((c) => (c ? c : undefined)),
});
export type CreateInspectionBody = z.input<typeof CreateInspectionBodySchema>;

/** How the engineer treated the AI: kept it, changed it, or classified manually (AI failed). */
export const INSPECTION_RESULTS = ['accepted', 'overridden', 'manual'] as const;
export const InspectionResultSchema = z.enum(INSPECTION_RESULTS);
export type InspectionResult = z.infer<typeof InspectionResultSchema>;

export const ListInspectionsQuerySchema = z.strictObject({
  defectType: DefectTypeSchema.optional(),
  result: InspectionResultSchema.optional(),
  batchId: z.uuid().optional(),
  page: z.coerce.number().int().min(1).default(1),
  pageSize: z.coerce.number().int().min(1).max(MAX_PAGE_SIZE).default(20),
});
export type ListInspectionsQuery = z.output<typeof ListInspectionsQuerySchema>;

export const DashboardQuerySchema = z.strictObject({
  batchId: z.uuid().optional(),
});
export type DashboardQuery = z.output<typeof DashboardQuerySchema>;

// ---------- Response DTOs ----------

export interface UserDto {
  id: string;
  name: string;
  role: Role;
}

export interface BatchDto {
  id: string;
  code: string;
  productName: string;
  productionLine: string;
  createdAt: string;
}

export interface PredictionDto {
  id: string;
  status: PredictionStatus;
  defectType: DefectType | null;
  confidence: number | null;
  provider: string;
  model: string;
  latencyMs: number;
  imageUrl: string;
  /** User-friendly reason when status is not `success`. */
  errorMessage: string | null;
  createdAt: string;
}

export interface InspectionDto {
  id: string;
  predictionId: string;
  batch: Pick<BatchDto, 'id' | 'code' | 'productName' | 'productionLine'>;
  /** null when the AI call failed and the engineer classified manually. */
  aiSuggestedDefectType: DefectType | null;
  aiConfidence: number | null;
  finalDefectType: DefectType;
  /** null when there was no AI suggestion to accept or override. */
  wasOverridden: boolean | null;
  comments: string | null;
  inspector: Pick<UserDto, 'id' | 'name'>;
  imageUrl: string;
  inspectedAt: string;
}

export interface PageDto<T> {
  items: T[];
  page: number;
  pageSize: number;
  total: number;
}

export interface DashboardDto {
  batchId: string | null;
  total: number;
  passed: number;
  rejected: number;
  /** Fraction 0..1, null when total is 0. */
  defectRate: number | null;
  /** Fraction 0..1 over inspections that had an AI suggestion; null when there are none. */
  aiAcceptanceRate: number | null;
  /** Inspections whose AI suggestion was accepted as-is (numerator of aiAcceptanceRate). */
  aiAcceptedCount: number;
  /** Number of inspections that had an AI suggestion (denominator of aiAcceptanceRate). */
  aiEvaluatedCount: number;
  /** Rejected units per defect type; every defect type is present, zeros included. */
  byDefectType: Record<RejectingDefectType, number>;
  /**
   * AI suggestion vs the engineer's final call, for inspections that had a suggestion.
   * Only non-zero cells are listed. Diagonal = accepted, off-diagonal = corrections.
   */
  aiVsFinal: AiVsFinalCell[];
}

export interface AiVsFinalCell {
  aiSuggested: DefectType;
  final: DefectType;
  count: number;
}

// ---------- Errors ----------

export const ERROR_CODES = [
  'VALIDATION_ERROR',
  'INVALID_FILE',
  'UNAUTHENTICATED',
  'FORBIDDEN',
  'NOT_FOUND',
  'ALREADY_INSPECTED',
  'RATE_LIMITED',
  'INTERNAL_ERROR',
] as const;
export type ErrorCode = (typeof ERROR_CODES)[number];

export interface ApiErrorBody {
  error: {
    code: ErrorCode;
    message: string;
    details?: { field: string; message: string }[];
  };
}
