import { vi } from 'vitest';

export const USERS = [
  { id: 'u-eng', name: 'Priya Singh', role: 'QUALITY_ENGINEER' },
  { id: 'u-sup', name: 'Rahul Mehta', role: 'SUPERVISOR' },
];

export const BATCHES = [
  {
    id: 'b-1',
    code: 'BATCH-001',
    productName: 'Steel Bracket — Model X200',
    productionLine: 'Line 3',
    createdAt: '2026-01-01T00:00:00.000Z',
  },
];

type Handler = (init: RequestInit | undefined, url: URL) => unknown;

/**
 * Stubs global fetch with a tiny router: `"METHOD /path": handler`.
 * Every call is recorded so tests can assert on what the UI sent.
 */
export function fakeApi(routes: Record<string, Handler | object>) {
  const calls: { method: string; path: string; init?: RequestInit }[] = [];
  const all: Record<string, Handler | object> = {
    'GET /api/users': USERS,
    'GET /api/batches': BATCHES,
    ...routes,
  };

  vi.stubGlobal(
    'fetch',
    vi.fn(async (input: string, init?: RequestInit) => {
      const url = new URL(input, 'http://localhost');
      const method = init?.method ?? 'GET';
      calls.push({ method, path: url.pathname, init });
      const route = all[`${method} ${url.pathname}`];
      if (route === undefined)
        return json({ error: { code: 'NOT_FOUND', message: 'no route' } }, 404);
      const body = typeof route === 'function' ? (route as Handler)(init, url) : route;
      if (body instanceof Response) return body;
      return json(body, method === 'POST' ? 201 : 200);
    }),
  );
  return { calls };
}

export function json(body: unknown, status = 200): Response {
  return new Response(JSON.stringify(body), {
    status,
    headers: { 'Content-Type': 'application/json' },
  });
}

export const prediction = (overrides: object = {}) => ({
  id: 'p-1',
  status: 'success',
  defectType: 'DENT',
  confidence: 0.83,
  provider: 'mock',
  model: 'mock-v1',
  latencyMs: 800,
  imageUrl: '/api/predictions/p-1/image',
  errorMessage: null,
  createdAt: '2026-01-01T00:00:00.000Z',
  ...overrides,
});
