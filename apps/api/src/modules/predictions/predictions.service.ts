import type { PredictionDto, UserDto } from '@qi/shared';
import type { DefectClassifier } from '../../ai/index.js';
import type { PrismaClient } from '../../db/client.js';
import { Prisma } from '../../generated/prisma/client.js';
import { notFound } from '../../http/errors.js';
import { detectImageType } from '../../http/upload.js';
import type { StorageService, StoredImage } from '../../storage/storage.js';
import { toPredictionDto } from './predictions.mapper.js';

export interface UploadedImage {
  buffer: Buffer;
  originalname: string;
}

export class PredictionsService {
  constructor(
    private readonly prisma: PrismaClient,
    private readonly classifier: DefectClassifier,
    private readonly storage: StorageService,
  ) {}

  /**
   * Step 1 of an inspection: store the photo, ask the AI, record the attempt.
   * A prediction row is written for every attempt, failed ones included, so the
   * engineer can still save a manual inspection and AI failures stay measurable.
   */
  async create(user: UserDto, file: UploadedImage): Promise<PredictionDto> {
    const mimeType = await detectImageType(file.buffer);
    const imageRef = await this.storage.save(file.buffer, mimeType);

    const result = await this.classifier.classify({
      bytes: file.buffer,
      mimeType,
      filename: file.originalname,
    });

    const row = await this.prisma.aiPrediction.create({
      data: {
        imageRef,
        provider: result.provider,
        model: result.model,
        status: result.status,
        parsedDefectType: result.defectType,
        confidence: result.confidence,
        rawResponse: result.rawResponse ?? Prisma.DbNull,
        errorMessage: result.errorDetail,
        latencyMs: result.latencyMs,
        createdById: user.id,
      },
    });

    return toPredictionDto(row, result.errorMessage);
  }

  async getImage(predictionId: string): Promise<StoredImage> {
    const row = await this.prisma.aiPrediction.findUnique({
      where: { id: predictionId },
      select: { imageRef: true },
    });
    const image = row && (await this.storage.read(row.imageRef));
    if (!image) throw notFound('Image not found');
    return image;
  }
}
