import { describe, expect, it } from 'vitest';
import { logger } from '../lib/logger.js';
import { DefectClassifier } from './defect-classifier.js';
import { MockVisionModel } from './mock-model.js';

const classifier = new DefectClassifier(new MockVisionModel(0), {
  timeoutMs: 1000,
  logger,
  retryDelayMs: 1,
});
const classify = (filename: string) =>
  classifier.classify({ bytes: Buffer.from('x'), mimeType: 'image/jpeg', filename });

describe('MockVisionModel (through the real parser)', () => {
  it.each([
    ['bracket-scratch.jpg', 'SCRATCH'],
    ['dent-01.png', 'DENT'],
    ['paint_issue.webp', 'PAINT_ISSUE'],
    ['missing-screw.jpg', 'MISSING_COMPONENT'],
    ['clean-unit.jpg', 'NO_DEFECT'],
    ['IMG_4821.jpg', 'NO_DEFECT'],
  ])('%s → %s', async (filename, defectType) => {
    expect(await classify(filename)).toMatchObject({
      status: 'success',
      defectType,
      provider: 'mock',
    });
  });

  it('simulates a provider failure for ai-error.*', async () => {
    expect((await classify('ai-error.jpg')).status).toBe('error');
  });

  it('simulates an unusable answer for ai-invalid.*', async () => {
    expect((await classify('ai-invalid.jpg')).status).toBe('invalid_output');
  });
});
