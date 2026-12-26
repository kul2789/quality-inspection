import { describe, expect, it, vi } from 'vitest';
import { logger } from '../lib/logger.js';
import { DefectClassifier } from './defect-classifier.js';
import {
  AiProviderError,
  type ImageInput,
  type VisionModel,
  type VisionModelResponse,
} from './types.js';

const image: ImageInput = { bytes: Buffer.from('x'), mimeType: 'image/png', filename: 'unit.png' };

function modelThat(generate: VisionModel['generate']): VisionModel {
  return { provider: 'fake', model: 'fake-1', generate };
}

const classify = (model: VisionModel, timeoutMs = 1000) =>
  new DefectClassifier(model, { timeoutMs, logger, retries: 0 }).classify(image);

const answer = (text: string, modelVersion?: string): VisionModelResponse => ({
  text,
  modelVersion,
});

describe('DefectClassifier', () => {
  it('returns success for a valid answer and keeps the raw text', async () => {
    const result = await classify(
      modelThat(async () => answer('{"defect_type":"DENT","confidence":0.83}')),
    );
    expect(result).toMatchObject({
      status: 'success',
      defectType: 'DENT',
      confidence: 0.83,
      provider: 'fake',
      model: 'fake-1',
      rawResponse: '{"defect_type":"DENT","confidence":0.83}',
      errorMessage: null,
      errorDetail: null,
    });
    expect(result.latencyMs).toBeGreaterThanOrEqual(0);
  });

  it('records the exact model version when the provider reports one', async () => {
    const result = await classify(
      modelThat(async () => answer('{"defect_type":"DENT","confidence":0.5}', 'fake-1.2.3')),
    );
    expect(result.model).toBe('fake-1.2.3');
  });

  it('returns invalid_output (not an exception) for an unusable answer', async () => {
    const result = await classify(
      modelThat(async () => answer('{"defect_type":"CRACK","confidence":0.9}')),
    );
    expect(result).toMatchObject({
      status: 'invalid_output',
      defectType: null,
      confidence: null,
      rawResponse: '{"defect_type":"CRACK","confidence":0.9}',
      errorDetail: 'Unsupported defect type "CRACK"',
    });
    expect(result.errorMessage).toMatch(/classify this unit manually/);
  });

  it.each([
    ['auth', /not configured correctly/],
    ['quota', /busy or out of quota/],
    ['unavailable', /unavailable/],
  ] as const)(
    'maps a %s provider failure to status error with a friendly message',
    async (kind, message) => {
      const result = await classify(
        modelThat(async () => {
          throw new AiProviderError(kind, 'boom');
        }),
      );
      expect(result).toMatchObject({ status: 'error', defectType: null, rawResponse: null });
      expect(result.errorMessage).toMatch(message);
      expect(result.errorDetail).toBe(`${kind}: boom`);
    },
  );

  it('handles an unexpected exception from a provider', async () => {
    const result = await classify(
      modelThat(async () => {
        throw new Error('socket hang up');
      }),
    );
    expect(result).toMatchObject({ status: 'error', errorDetail: 'unknown: socket hang up' });
  });

  it('times out a slow provider', async () => {
    const slow = modelThat(
      (_image, signal) =>
        new Promise((_resolve, reject) =>
          signal.addEventListener('abort', () => reject(signal.reason)),
        ),
    );
    const result = await classify(slow, 20);
    expect(result.status).toBe('error');
    expect(result.errorMessage).toMatch(/took too long/);
  });

  it('never leaks the technical detail into the user message', async () => {
    const result = await classify(
      modelThat(async () => {
        throw new AiProviderError('auth', 'API key AIza-secret is invalid');
      }),
    );
    expect(result.errorMessage).not.toMatch(/AIza/);
  });
});

describe('DefectClassifier retries', () => {
  const ok = answer('{"defect_type":"SCRATCH","confidence":0.9}');

  function flakyModel(failures: AiProviderError[]) {
    const generate = vi.fn(async () => {
      const failure = failures.shift();
      if (failure) throw failure;
      return ok;
    });
    return { model: modelThat(generate), generate };
  }

  const withRetry = (model: VisionModel, timeoutMs = 1000) =>
    new DefectClassifier(model, { timeoutMs, logger, retries: 1, retryDelayMs: 1 }).classify(image);

  it('retries once after a transient "unavailable" failure', async () => {
    const { model, generate } = flakyModel([new AiProviderError('unavailable', 'HTTP 503')]);
    expect((await withRetry(model)).status).toBe('success');
    expect(generate).toHaveBeenCalledTimes(2);
  });

  it('gives up after the retry budget', async () => {
    const { model, generate } = flakyModel([
      new AiProviderError('unavailable', 'HTTP 503'),
      new AiProviderError('unavailable', 'HTTP 503'),
    ]);
    expect((await withRetry(model)).status).toBe('error');
    expect(generate).toHaveBeenCalledTimes(2);
  });

  it.each(['quota', 'auth', 'bad_request'] as const)('does not retry %s failures', async (kind) => {
    const { model, generate } = flakyModel([new AiProviderError(kind, 'nope')]);
    expect((await withRetry(model)).status).toBe('error');
    expect(generate).toHaveBeenCalledOnce();
  });
});
