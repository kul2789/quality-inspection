import type { InspectionDto } from '@qi/shared';
import type { Prisma } from '../../generated/prisma/client.js';
import { imageUrlFor } from '../predictions/predictions.mapper.js';

/** What every inspection query must load to build the DTO. */
export const inspectionInclude = {
  batch: { select: { id: true, code: true, productName: true, productionLine: true } },
  inspector: { select: { id: true, name: true } },
  aiPrediction: { select: { confidence: true } },
} satisfies Prisma.InspectionInclude;

export type InspectionWithRelations = Prisma.InspectionGetPayload<{
  include: typeof inspectionInclude;
}>;

export function toInspectionDto(row: InspectionWithRelations): InspectionDto {
  return {
    id: row.id,
    predictionId: row.aiPredictionId,
    batch: row.batch,
    aiSuggestedDefectType: row.aiSuggestedDefectType,
    // Confidence belongs to the suggestion; without one it's meaningless.
    aiConfidence: row.aiSuggestedDefectType ? row.aiPrediction.confidence : null,
    finalDefectType: row.finalDefectType,
    wasOverridden: row.wasOverridden,
    comments: row.comments,
    inspector: row.inspector,
    imageUrl: imageUrlFor(row.aiPredictionId),
    inspectedAt: row.inspectedAt.toISOString(),
  };
}
