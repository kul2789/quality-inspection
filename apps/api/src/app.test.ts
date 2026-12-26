import { pino } from 'pino';
import request from 'supertest';
import { describe, expect, it } from 'vitest';
import { createApp, type AppDeps } from './app.js';

describe('request logging', () => {
  it('never writes cookies, auth or the user id header to the logs', async () => {
    const lines: string[] = [];
    const logger = pino({ level: 'info' }, { write: (line: string) => void lines.push(line) });
    // A non-/api path reaches the 404 handler without touching the database.
    const app = createApp({ logger } as unknown as AppDeps);

    await request(app)
      .get('/not-a-route')
      .set('Cookie', 'session=very-secret-cookie')
      .set('Authorization', 'Bearer very-secret-token')
      .set('X-User-Id', 'very-secret-user');

    const output = lines.join('');
    expect(output).toContain('"url":"/not-a-route"');
    expect(output).toContain('"statusCode":404');
    expect(output).not.toMatch(/very-secret|cookie|authorization|x-user-id/i);
  });
});
