import type { Logger } from '../lib/logger.js';
import { parseModelOutput } from './parse-output.js';
import {
  AiProviderError,
  type AiFailureKind,
  type ClassificationResult,
  type ImageInput,
  type VisionModel,
  type VisionModelResponse,
} from './types.js';

const USER_MESSAGES: Record<AiFailureKind | 'invalid_output', string> = {
  timeout: 'The AI took too long to respond. Please classify this unit manually.',
  auth: 'The AI service is not configured correctly. Please classify this unit manually.',
  quota: 'The AI service is busy or out of quota. Please classify this unit manually.',
  unavailable: 'The AI service is unavailable right now. Please classify this unit manually.',
  bad_request: 'The AI service could not process this image. Please classify this unit manually.',
  unknown: 'The AI request failed. Please classify this unit manually.',
  invalid_output: "The AI's answer could not be understood. Please classify this unit manually.",
};

export interface ClassifierOptions {
  timeoutMs: number;
  logger: Logger;
  /** Extra attempts after a transient "unavailable" failure (e.g. HTTP 503). Default 1. */
  retries?: number;
  retryDelayMs?: number;
}

/**
 * Runs one classification against any VisionModel and always returns a result:
 * success, invalid_output (model answered, but not usably) or error (the call failed).
 * This is the only place that decides what counts as a trustworthy AI answer.
 */
export class DefectClassifier {
  constructor(
    private readonly model: VisionModel,
    private readonly options: ClassifierOptions,
  ) {}

  get provider(): string {
    return this.model.provider;
  }

  async classify(image: ImageInput): Promise<ClassificationResult> {
    const started = performance.now();
    const base = { provider: this.model.provider, model: this.model.model };
    // One budget for all attempts, so a retry can never make the user wait longer.
    const signal = AbortSignal.timeout(this.options.timeoutMs);
    const elapsed = () => Math.round(performance.now() - started);

    try {
      const response = await this.generateWithRetry(image, signal);
      const model = response.modelVersion ?? base.model;
      const parsed = parseModelOutput(response.text);

      if (!parsed.ok) {
        this.options.logger.warn({ ...base, reason: parsed.reason }, 'AI returned invalid output');
        return {
          ...base,
          model,
          status: 'invalid_output',
          defectType: null,
          confidence: null,
          latencyMs: elapsed(),
          rawResponse: response.text,
          errorMessage: USER_MESSAGES.invalid_output,
          errorDetail: parsed.reason,
        };
      }

      return {
        ...base,
        model,
        status: 'success',
        defectType: parsed.defectType,
        confidence: parsed.confidence,
        latencyMs: elapsed(),
        rawResponse: response.text,
        errorMessage: null,
        errorDetail: null,
      };
    } catch (err) {
      const kind = signal.aborted ? 'timeout' : toFailureKind(err);
      this.options.logger.warn({ ...base, kind, err }, 'AI call failed');
      return {
        ...base,
        status: 'error',
        defectType: null,
        confidence: null,
        latencyMs: elapsed(),
        rawResponse: null,
        errorMessage: USER_MESSAGES[kind],
        errorDetail: `${kind}: ${err instanceof Error ? err.message : String(err)}`,
      };
    }
  }

  /**
   * Retries only transient overload (kind "unavailable"), and only within the timeout.
   * Auth, quota and bad-request failures won't fix themselves, so they fail fast.
   */
  private async generateWithRetry(
    image: ImageInput,
    signal: AbortSignal,
  ): Promise<VisionModelResponse> {
    const retries = this.options.retries ?? 1;
    for (let attempt = 0; ; attempt++) {
      try {
        return await this.model.generate(image, signal);
      } catch (err) {
        const retryable = toFailureKind(err) === 'unavailable' && !signal.aborted;
        if (!retryable || attempt >= retries) throw err;
        this.options.logger.info({ provider: this.model.provider, attempt }, 'Retrying AI call');
        await delay(this.options.retryDelayMs ?? 1000, signal);
      }
    }
  }
}

function toFailureKind(err: unknown): AiFailureKind {
  return err instanceof AiProviderError ? err.kind : 'unknown';
}

function delay(ms: number, signal: AbortSignal): Promise<void> {
  return new Promise((resolve, reject) => {
    const timer = setTimeout(resolve, ms);
    signal.addEventListener(
      'abort',
      () => {
        clearTimeout(timer);
        reject(signal.reason as Error);
      },
      { once: true },
    );
  });
}
