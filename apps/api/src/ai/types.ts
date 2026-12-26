import type { DefectType, PredictionStatus } from '@qi/shared';

export interface ImageInput {
  bytes: Buffer;
  mimeType: string;
  /** Original upload name. Only the mock provider looks at it. */
  filename: string;
}

/**
 * A vision model provider (Gemini, mock, ...). Its only job is to send the image and
 * prompt and return the model's raw text. It throws `AiProviderError` on failure.
 * Parsing, validation, timing and timeouts are NOT its concern; see `DefectClassifier`.
 */
export interface VisionModel {
  readonly provider: string;
  readonly model: string;
  generate(image: ImageInput, signal: AbortSignal): Promise<VisionModelResponse>;
}

export interface VisionModelResponse {
  text: string;
  /** Exact model version, when the provider reports it (e.g. behind a "latest" alias). */
  modelVersion?: string;
}

/** Outcome of one classification attempt. Never thrown, always returned. */
export interface ClassificationResult {
  status: PredictionStatus;
  /** Set only when status = success. */
  defectType: DefectType | null;
  confidence: number | null;
  provider: string;
  model: string;
  latencyMs: number;
  /** The model's raw answer, kept for audit/debugging. Never sent to the client. */
  rawResponse: string | null;
  /** Safe to show the user. */
  errorMessage: string | null;
  /** Technical reason for a failure, stored for debugging. Never sent to the client. */
  errorDetail: string | null;
}

export type AiFailureKind =
  'timeout' | 'auth' | 'quota' | 'unavailable' | 'bad_request' | 'unknown';

/** A provider failure, classified so we can show the user a helpful message. */
export class AiProviderError extends Error {
  constructor(
    readonly kind: AiFailureKind,
    message: string,
    options?: { cause?: unknown },
  ) {
    super(message, options);
    this.name = 'AiProviderError';
  }
}
