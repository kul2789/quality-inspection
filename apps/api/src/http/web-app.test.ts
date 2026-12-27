import { mkdir, mkdtemp, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import express from 'express';
import supertest from 'supertest';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { logger } from '../lib/logger.js';
import { errorHandler, notFoundHandler } from './error-handler.js';
import { webAppRouter } from './web-app.js';

let dir: string;
let request: ReturnType<typeof supertest>;

beforeAll(async () => {
  dir = await mkdtemp(join(tmpdir(), 'qi-web-'));
  await mkdir(join(dir, 'assets'));
  await writeFile(join(dir, 'index.html'), '<!doctype html><div id="root"></div>');
  await writeFile(join(dir, 'assets', 'index-abc123.js'), 'console.log(1)');
  await writeFile(join(dir, 'favicon.svg'), '<svg/>');

  // Same order as createApp(): API routes first, then the web app, then the 404 handler.
  const app = express();
  app.get('/api/health', (_req, res) => res.json({ status: 'ok' }));
  app.use(webAppRouter(dir));
  app.use(notFoundHandler);
  app.use(errorHandler(logger));
  request = supertest(app);
});
afterAll(() => rm(dir, { recursive: true, force: true }));

describe('webAppRouter', () => {
  it('serves index.html at / without caching', async () => {
    const res = await request.get('/');
    expect(res.status).toBe(200);
    expect(res.text).toContain('id="root"');
    expect(res.headers['cache-control']).toBe('no-cache');
  });

  it.each(['/dashboard', '/inspections', '/some/deep/route'])(
    'serves index.html for the client route %s',
    async (path) => {
      const res = await request.get(path);
      expect(res.status).toBe(200);
      expect(res.type).toBe('text/html');
      expect(res.text).toContain('id="root"');
    },
  );

  it('caches hashed assets for a year', async () => {
    const res = await request.get('/assets/index-abc123.js');
    expect(res.status).toBe(200);
    expect(res.headers['cache-control']).toBe('public, max-age=31536000, immutable');
  });

  it('serves other top-level files', async () => {
    const res = await request.get('/favicon.svg');
    expect(res.status).toBe(200);
  });

  it('returns 404 for a missing asset instead of index.html', async () => {
    const res = await request.get('/assets/missing.js');
    expect(res.status).toBe(404);
    expect(res.body.error.code).toBe('NOT_FOUND');
  });

  it('leaves /api alone: real routes work and unknown ones are a JSON 404', async () => {
    expect((await request.get('/api/health')).body).toEqual({ status: 'ok' });
    const res = await request.get('/api/nope');
    expect(res.status).toBe(404);
    expect(res.body.error.code).toBe('NOT_FOUND');
  });

  it('refuses to start without a built index.html', () => {
    expect(() => webAppRouter(join(dir, 'assets'))).toThrow(/index.html/);
  });
});
