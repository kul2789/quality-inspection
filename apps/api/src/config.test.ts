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

describe('loadConfig: photo storage', () => {
  it('defaults to local disk under ./uploads', () => {
    expect(loadConfig(base)).toMatchObject({ STORAGE_DRIVER: 'local', UPLOAD_DIR: './uploads' });
  });

  it('requires S3_BUCKET and AWS_REGION for s3', () => {
    expect(() => loadConfig({ ...base, STORAGE_DRIVER: 's3' })).toThrow(
      /S3_BUCKET[\s\S]*AWS_REGION/,
    );
    expect(
      loadConfig({ ...base, STORAGE_DRIVER: 's3', S3_BUCKET: 'b', AWS_REGION: 'ap-south-1' }),
    ).toMatchObject({ STORAGE_DRIVER: 's3', S3_BUCKET: 'b', S3_PREFIX: 'photos/' });
  });

  it.each(['photos', '/photos/', '../x/'])('rejects the S3_PREFIX %j', (prefix) => {
    expect(() =>
      loadConfig({
        ...base,
        STORAGE_DRIVER: 's3',
        S3_BUCKET: 'b',
        AWS_REGION: 'ap-south-1',
        S3_PREFIX: prefix,
      }),
    ).toThrow(/S3_PREFIX/);
  });
});

describe('loadConfig: production serving', () => {
  it('listens on all interfaces and serves no web app by default', () => {
    const cfg = loadConfig(base);
    expect(cfg.HOST).toBe('0.0.0.0');
    expect(cfg.WEB_DIST_DIR).toBeUndefined();
    expect(cfg.TRUST_PROXY).toBeUndefined();
  });

  it('reads HOST, WEB_DIST_DIR and TRUST_PROXY', () => {
    expect(
      loadConfig({
        ...base,
        HOST: '127.0.0.1',
        WEB_DIST_DIR: '../web/dist',
        TRUST_PROXY: 'loopback',
      }),
    ).toMatchObject({ HOST: '127.0.0.1', WEB_DIST_DIR: '../web/dist', TRUST_PROXY: 'loopback' });
  });
});
