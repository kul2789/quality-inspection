import { describe, expect, it } from 'vitest';
import { loadConfig } from './config.js';

const base = { DATABASE_URL: 'postgresql://u@localhost:5432/db' };

describe('loadConfig', () => {
  it('defaults to the mock AI provider', () => {
    expect(loadConfig(base)).toMatchObject({ AI_PROVIDER: 'mock', PORT: 3000 });
  });

  it('fails fast when DATABASE_URL is missing', () => {
    expect(() => loadConfig({})).toThrow(/DATABASE_URL/);
  });

  it('requires an API key for gemini', () => {
    expect(() => loadConfig({ ...base, AI_PROVIDER: 'gemini' })).toThrow(/GEMINI_API_KEY/);
    expect(loadConfig({ ...base, AI_PROVIDER: 'gemini', GEMINI_API_KEY: 'k' }).AI_PROVIDER).toBe(
      'gemini',
    );
  });
});
