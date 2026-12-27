import { existsSync } from 'node:fs';
import { join, resolve } from 'node:path';
import express, { Router } from 'express';
import { notFound } from './errors.js';

/**
 * Serves the built React app (apps/web/dist) from the API, so production needs one
 * process, one port and one origin (no CORS). Hashed files under /assets are cached
 * for a year; index.html is never cached, so a deploy shows up on the next load.
 * Any other GET that isn't /api gets index.html, for client-side routes.
 */
export function webAppRouter(distDir: string): Router {
  const dir = resolve(distDir);
  const indexHtml = join(dir, 'index.html');
  if (!existsSync(indexHtml)) {
    throw new Error(`WEB_DIST_DIR has no index.html: ${dir} (run the web build first)`);
  }

  const router = Router();
  router.use('/assets', express.static(join(dir, 'assets'), { immutable: true, maxAge: '1y' }));
  // A missing asset is a 404, never index.html (that would be served as broken JS/CSS).
  router.use('/assets', (_req, _res, next) => next(notFound('Asset not found')));
  router.use(express.static(dir, { index: false, maxAge: 0 }));
  router.get(/^(?!\/api(\/|$)).*/, (_req, res) => {
    res.set('Cache-Control', 'no-cache').sendFile(indexHtml);
  });
  return router;
}
