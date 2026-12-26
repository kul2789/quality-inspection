import { USER_ID_HEADER, type ApiErrorBody } from '@qi/shared';

/** An error response from the API, in the standard `{ error: {...} }` format. */
export class ApiError extends Error {
  constructor(
    readonly status: number,
    readonly body: ApiErrorBody['error'],
  ) {
    super(body.message);
    this.name = 'ApiError';
  }
}

let currentUserId: string | null = null;

/** Called by the user switcher; every request after this acts as that user. */
export function setApiUser(id: string | null): void {
  currentUserId = id;
}

export function getApiUser(): string | null {
  return currentUserId;
}

export async function apiFetch<T>(path: string, init: RequestInit = {}): Promise<T> {
  const headers = new Headers(init.headers);
  if (currentUserId) headers.set(USER_ID_HEADER, currentUserId);
  if (init.body && !(init.body instanceof FormData))
    headers.set('Content-Type', 'application/json');

  const res = await fetch(path, { ...init, headers });
  const body: unknown = res.status === 204 ? null : await res.json().catch(() => null);

  if (!res.ok) {
    const error = (body as ApiErrorBody | null)?.error ?? {
      code: 'INTERNAL_ERROR',
      message: `Request failed (${res.status})`,
    };
    throw new ApiError(res.status, error);
  }
  return body as T;
}
