import type { DefectType } from '@qi/shared';
import { readFile } from 'node:fs/promises';
import { join } from 'node:path';
import { deriveOverride } from '../modules/inspections/override.js';
import type { StorageService } from '../storage/storage.js';
import type { PrismaClient } from './client.js';
import { SEED_USERS } from './seed-data.js';

/**
 * Ten demo inspections shaped like the brief's worked example (6 passed, 4 rejected:
 * Scratch 1, Dent 2, Paint 1; AI accepted 8, overridden 2), so the dashboard can be
 * checked against the brief on first run. Marked provider "seed" so they're never
 * mistaken for real AI calls.
 */
const DEMO: { photo: string; ai: DefectType; final: DefectType; comments?: string }[] = [
  { photo: 'clean.jpg', ai: 'NO_DEFECT', final: 'NO_DEFECT' },
  { photo: 'clean.jpg', ai: 'NO_DEFECT', final: 'NO_DEFECT' },
  { photo: 'clean.jpg', ai: 'NO_DEFECT', final: 'NO_DEFECT' },
  { photo: 'clean.jpg', ai: 'NO_DEFECT', final: 'NO_DEFECT' },
  { photo: 'clean.jpg', ai: 'NO_DEFECT', final: 'NO_DEFECT' },
  {
    photo: 'dent.jpg',
    ai: 'DENT',
    final: 'NO_DEFECT',
    comments: 'Shadow from the lighting, surface is flat',
  },
  { photo: 'scratch.jpg', ai: 'SCRATCH', final: 'SCRATCH' },
  { photo: 'dent.jpg', ai: 'DENT', final: 'DENT' },
  { photo: 'dent.jpg', ai: 'DENT', final: 'DENT' },
  {
    photo: 'paint.jpg',
    ai: 'DENT',
    final: 'PAINT_ISSUE',
    comments: 'Discoloration near the mounting hole, not a dent',
  },
];

const MIME = 'image/jpeg';

/** Adds the demo set only to an empty database, so it never mixes with real data. */
export async function seedDemoInspections(
  prisma: PrismaClient,
  storage: StorageService,
  samplesDir: string,
): Promise<number> {
  if ((await prisma.inspection.count()) > 0) return 0;

  const batch = await prisma.batch.findUniqueOrThrow({ where: { code: 'BATCH-001' } });
  const engineers = SEED_USERS.filter((u) => u.role === 'QUALITY_ENGINEER');
  const start = Date.now() - DEMO.length * 15 * 60 * 1000;

  for (const [i, demo] of DEMO.entries()) {
    const bytes = await readFile(join(samplesDir, demo.photo));
    const imageRef = await storage.save(bytes, MIME);
    const inspector = engineers[i % engineers.length]!;
    const at = new Date(start + i * 15 * 60 * 1000);

    const prediction = await prisma.aiPrediction.create({
      data: {
        imageRef,
        provider: 'seed',
        model: 'demo-data',
        status: 'success',
        parsedDefectType: demo.ai,
        confidence: 0.9,
        latencyMs: 0,
        createdById: inspector.id,
        createdAt: at,
      },
    });
    await prisma.inspection.create({
      data: {
        batchId: batch.id,
        aiPredictionId: prediction.id,
        aiSuggestedDefectType: demo.ai,
        finalDefectType: demo.final,
        wasOverridden: deriveOverride(demo.ai, demo.final),
        comments: demo.comments ?? null,
        inspectorId: inspector.id,
        inspectedAt: at,
      },
    });
  }
  return DEMO.length;
}
