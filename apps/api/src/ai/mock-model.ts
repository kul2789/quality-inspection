import type { DefectType } from '@qi/shared';
import {
  AiProviderError,
  type ImageInput,
  type VisionModel,
  type VisionModelResponse,
} from './types.js';

/** Filename keyword → answer. First match wins. */
const KEYWORDS: [RegExp, DefectType, number][] = [
  [/scratch/i, 'SCRATCH', 0.91],
  [/dent/i, 'DENT', 0.83],
  [/paint/i, 'PAINT_ISSUE', 0.77],
  [/missing/i, 'MISSING_COMPONENT', 0.88],
  [/clean|ok|good|no[-_ ]?defect/i, 'NO_DEFECT', 0.95],
];

/**
 * Stand-in for a real vision model, so the app runs and tests pass without an API key.
 * It answers from the upload's filename, and special names simulate failures:
 *   ai-error.*   → provider failure (status "error")
 *   ai-invalid.* → unusable answer (status "invalid_output")
 * Its raw text goes through the same parser as a real model's.
 */
export class MockVisionModel implements VisionModel {
  readonly provider = 'mock';
  readonly model = 'mock-v1';

  constructor(private readonly delayMs = 0) {}

  async generate(image: ImageInput, signal: AbortSignal): Promise<VisionModelResponse> {
    if (this.delayMs > 0) await sleep(this.delayMs, signal);

    if (/ai-error/i.test(image.filename)) {
      throw new AiProviderError('unavailable', 'Simulated provider failure');
    }
    if (/ai-invalid/i.test(image.filename)) {
      return { text: 'Looks like it might be a crack, hard to say.' };
    }

    const [, defectType, confidence] = KEYWORDS.find(([re]) => re.test(image.filename)) ?? [
      null,
      'NO_DEFECT',
      0.6,
    ];
    return { text: JSON.stringify({ defect_type: defectType, confidence }) };
  }
}

function sleep(ms: number, signal: AbortSignal): Promise<void> {
  return new Promise((resolve, reject) => {
    const timer = setTimeout(resolve, ms);
    signal.addEventListener('abort', () => {
      clearTimeout(timer);
      reject(signal.reason);
    });
  });
}
