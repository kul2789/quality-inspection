import type { PredictionDto } from '@qi/shared';
import type { AiPrediction } from '../../generated/prisma/client.js';

export const imageUrlFor = (predictionId: string) => `/api/predictions/${predictionId}/image`;

/** `errorMessage` is the user-facing text; the stored technical detail is never exposed. */
export function toPredictionDto(row: AiPrediction, errorMessage: string | null): PredictionDto {
  return {
    id: row.id,
    status: row.status,
    defectType: row.parsedDefectType,
    confidence: row.confidence,
    provider: row.provider,
    model: row.model,
    latencyMs: row.latencyMs,
    imageUrl: imageUrlFor(row.id),
    errorMessage,
    createdAt: row.createdAt.toISOString(),
  };
}
