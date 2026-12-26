import type { Config } from '../config.js';
import type { Logger } from '../lib/logger.js';
import { DefectClassifier } from './defect-classifier.js';
import { GeminiVisionModel } from './gemini-model.js';
import { MockVisionModel } from './mock-model.js';
import type { VisionModel } from './types.js';

export { DefectClassifier } from './defect-classifier.js';
export type { ClassificationResult, ImageInput, VisionModel } from './types.js';

/** Picks the provider from AI_PROVIDER. Adding a provider = one class + one case here. */
export function createVisionModel(config: Config): VisionModel {
  switch (config.AI_PROVIDER) {
    case 'gemini':
      return new GeminiVisionModel(config.GEMINI_MODEL, { apiKey: config.GEMINI_API_KEY! });
    case 'mock':
      return new MockVisionModel(config.MOCK_AI_DELAY_MS);
  }
}

export function createClassifier(config: Config, logger: Logger): DefectClassifier {
  return new DefectClassifier(createVisionModel(config), {
    timeoutMs: config.AI_TIMEOUT_MS,
    logger,
  });
}
