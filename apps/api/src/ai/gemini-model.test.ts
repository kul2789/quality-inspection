import { ApiError } from '@google/genai';
import { describe, expect, it, vi } from 'vitest';
import {
  classifyGeminiError,
  describeGeminiError,
  GeminiVisionModel,
  type GeminiModelsApi,
} from './gemini-model.js';
import { RESPONSE_JSON_SCHEMA } from './prompt.js';
import { AiProviderError } from './types.js';

const image = { bytes: Buffer.from('fake-bytes'), mimeType: 'image/jpeg', filename: 'x.jpg' };
const signal = () => new AbortController().signal;

function fakeModels(impl: GeminiModelsApi['generateContent']): GeminiModelsApi {
  return { generateContent: vi.fn(impl) };
}

describe('GeminiVisionModel', () => {
  it('sends the image inline with the JSON schema and returns the text', async () => {
    const models = fakeModels(
      async () =>
        ({
          text: '{"defect_type":"DENT","confidence":0.8}',
          modelVersion: 'gemini-x-001',
        }) as never,
    );
    const model = new GeminiVisionModel('gemini-test', { models });

    const result = await model.generate(image, signal());

    expect(result).toEqual({
      text: '{"defect_type":"DENT","confidence":0.8}',
      modelVersion: 'gemini-x-001',
    });
    const request = vi.mocked(models.generateContent).mock.calls[0]![0];
    expect(request.model).toBe('gemini-test');
    expect(request.config).toMatchObject({
      responseMimeType: 'application/json',
      responseJsonSchema: RESPONSE_JSON_SCHEMA,
      temperature: 0,
    });
    expect(JSON.stringify(request.contents)).toContain(image.bytes.toString('base64'));
  });

  it('passes an empty response through (the parser turns it into invalid_output)', async () => {
    const model = new GeminiVisionModel('m', {
      models: fakeModels(async () => ({ text: undefined }) as never),
    });
    expect((await model.generate(image, signal())).text).toBe('');
  });

  it('wraps SDK errors in AiProviderError', async () => {
    const models = fakeModels(async () => {
      throw new ApiError({ message: 'Resource exhausted', status: 429 });
    });
    const error = await new GeminiVisionModel('m', { models })
      .generate(image, signal())
      .catch((e) => e);
    expect(error).toBeInstanceOf(AiProviderError);
    expect(error.kind).toBe('quota');
  });
});

describe('classifyGeminiError', () => {
  it.each([
    [
      new ApiError({ message: 'API key not valid. Please pass a valid API key.', status: 400 }),
      'auth',
    ],
    [new ApiError({ message: 'Permission denied', status: 403 }), 'auth'],
    [new ApiError({ message: 'Quota exceeded', status: 429 }), 'quota'],
    [new ApiError({ message: 'Model not found', status: 404 }), 'bad_request'],
    [new ApiError({ message: 'Internal', status: 503 }), 'unavailable'],
    [new TypeError('fetch failed'), 'unavailable'],
    [new Error('???'), 'unknown'],
  ])('%s → %s', (err, kind) => {
    expect(classifyGeminiError(err)).toBe(kind);
  });
});

describe('describeGeminiError', () => {
  it('extracts the message from the JSON error body', () => {
    const body = JSON.stringify({
      error: { code: 503, message: 'This model is currently experiencing high demand.' },
    });
    expect(describeGeminiError(new ApiError({ message: body, status: 503 }))).toBe(
      'HTTP 503: This model is currently experiencing high demand.',
    );
  });

  it('falls back to the raw message', () => {
    expect(describeGeminiError(new ApiError({ message: 'plain', status: 500 }))).toBe(
      'HTTP 500: plain',
    );
  });
});
