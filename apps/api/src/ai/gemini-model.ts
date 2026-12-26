import { ApiError, GoogleGenAI } from '@google/genai';
import { CLASSIFICATION_PROMPT, RESPONSE_JSON_SCHEMA } from './prompt.js';
import {
  AiProviderError,
  type AiFailureKind,
  type ImageInput,
  type VisionModel,
  type VisionModelResponse,
} from './types.js';

/** The subset of the SDK we use, so tests can pass a fake. */
export type GeminiModelsApi = Pick<GoogleGenAI['models'], 'generateContent'>;

export class GeminiVisionModel implements VisionModel {
  readonly provider = 'gemini';
  private readonly models: GeminiModelsApi;

  constructor(
    readonly model: string,
    options: { apiKey: string } | { models: GeminiModelsApi },
  ) {
    this.models =
      'models' in options ? options.models : new GoogleGenAI({ apiKey: options.apiKey }).models;
  }

  async generate(image: ImageInput, signal: AbortSignal): Promise<VisionModelResponse> {
    try {
      const response = await this.models.generateContent({
        model: this.model,
        contents: [
          {
            role: 'user',
            parts: [
              { inlineData: { mimeType: image.mimeType, data: image.bytes.toString('base64') } },
              { text: CLASSIFICATION_PROMPT },
            ],
          },
        ],
        config: {
          abortSignal: signal,
          temperature: 0,
          responseMimeType: 'application/json',
          responseJsonSchema: RESPONSE_JSON_SCHEMA,
        },
      });

      // Empty text (e.g. blocked by a safety filter) is passed on and becomes invalid_output.
      return { text: response.text ?? '', modelVersion: response.modelVersion ?? undefined };
    } catch (err) {
      if (signal.aborted)
        throw new AiProviderError('timeout', 'Gemini request timed out', { cause: err });
      throw new AiProviderError(classifyGeminiError(err), 'Gemini request failed', { cause: err });
    }
  }
}

export function classifyGeminiError(err: unknown): AiFailureKind {
  if (err instanceof ApiError) {
    if (err.status === 401 || err.status === 403) return 'auth';
    // Gemini reports a bad key as 400 INVALID_ARGUMENT
    if (err.status === 400 && /api key/i.test(err.message)) return 'auth';
    if (err.status === 429) return 'quota';
    if (err.status === 400 || err.status === 404) return 'bad_request';
    if (err.status >= 500) return 'unavailable';
  }
  if (err instanceof TypeError) return 'unavailable'; // fetch network failure
  return 'unknown';
}

/** A short, readable reason for logs/DB, e.g. "HTTP 503: This model is currently experiencing high demand". */
export function describeGeminiError(err: unknown): string {
  if (err instanceof ApiError) {
    let message = err.message;
    try {
      // The SDK puts the raw JSON error body in `message`.
      const body = JSON.parse(err.message) as { error?: { message?: string } };
      message = body.error?.message ?? message;
    } catch {
      // not JSON, keep as is
    }
    return `HTTP ${err.status}: ${message}`.slice(0, 300);
  }
  return err instanceof Error ? err.message.slice(0, 300) : 'Gemini request failed';
}
