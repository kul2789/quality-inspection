import type {
  CreateInspectionBody,
  InspectionDto,
  InspectionResult,
  ListInspectionsQuery,
  PageDto,
  UserDto,
} from '@qi/shared';
import type { PrismaClient } from '../../db/client.js';
import { Prisma } from '../../generated/prisma/client.js';
import { AppError, notFound } from '../../http/errors.js';
import { inspectionInclude, toInspectionDto } from './inspections.mapper.js';
import { deriveOverride } from './override.js';

const WAS_OVERRIDDEN_BY_RESULT: Record<InspectionResult, boolean | null> = {
  accepted: false,
  overridden: true,
  manual: null, // the AI failed, nothing to accept or override
};

type ValidCreateBody = Omit<CreateInspectionBody, 'comments'> & { comments?: string | undefined };

export class InspectionsService {
  constructor(private readonly prisma: PrismaClient) {}

  /**
   * Step 2 of an inspection: record the engineer's final call against a prediction.
   * The AI's suggestion and `wasOverridden` come from the stored prediction, never the client.
   */
  async create(user: UserDto, body: ValidCreateBody): Promise<InspectionDto> {
    const prediction = await this.prisma.aiPrediction.findUnique({
      where: { id: body.predictionId },
    });
    // Someone else's prediction looks exactly like a missing one: no information leak.
    if (!prediction || prediction.createdById !== user.id) {
      throw notFound('Prediction not found');
    }

    const batch = await this.prisma.batch.findUnique({ where: { id: body.batchId } });
    if (!batch) {
      throw new AppError(400, 'VALIDATION_ERROR', 'Invalid request', [
        { field: 'batchId', message: 'Unknown batch' },
      ]);
    }

    const aiSuggested = prediction.status === 'success' ? prediction.parsedDefectType : null;

    try {
      const row = await this.prisma.inspection.create({
        data: {
          batchId: batch.id,
          aiPredictionId: prediction.id,
          aiSuggestedDefectType: aiSuggested,
          finalDefectType: body.finalDefectType,
          wasOverridden: deriveOverride(aiSuggested, body.finalDefectType),
          comments: body.comments ?? null,
          inspectorId: user.id,
        },
        include: inspectionInclude,
      });
      return toInspectionDto(row);
    } catch (err) {
      // The UNIQUE constraint on ai_prediction_id is the real guard against double submits
      // (a pre-check would race). Translate it into a clear 409.
      if (err instanceof Prisma.PrismaClientKnownRequestError && err.code === 'P2002') {
        throw new AppError(409, 'ALREADY_INSPECTED', 'This photo has already been inspected');
      }
      throw err;
    }
  }

  async list(query: ListInspectionsQuery): Promise<PageDto<InspectionDto>> {
    const where: Prisma.InspectionWhereInput = {
      ...(query.defectType ? { finalDefectType: query.defectType } : {}),
      ...(query.batchId ? { batchId: query.batchId } : {}),
      ...(query.result ? { wasOverridden: WAS_OVERRIDDEN_BY_RESULT[query.result] } : {}),
    };

    const [rows, total] = await this.prisma.$transaction([
      this.prisma.inspection.findMany({
        where,
        include: inspectionInclude,
        // id breaks ties so pages are stable when timestamps collide
        orderBy: [{ inspectedAt: 'desc' }, { id: 'desc' }],
        skip: (query.page - 1) * query.pageSize,
        take: query.pageSize,
      }),
      this.prisma.inspection.count({ where }),
    ]);

    return {
      items: rows.map(toInspectionDto),
      page: query.page,
      pageSize: query.pageSize,
      total,
    };
  }
}
