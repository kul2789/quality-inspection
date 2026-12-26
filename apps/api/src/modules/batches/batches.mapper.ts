import type { BatchDto } from '@qi/shared';
import type { Batch } from '../../generated/prisma/client.js';

export function toBatchDto(batch: Batch): BatchDto {
  return {
    id: batch.id,
    code: batch.code,
    productName: batch.productName,
    productionLine: batch.productionLine,
    createdAt: batch.createdAt.toISOString(),
  };
}
