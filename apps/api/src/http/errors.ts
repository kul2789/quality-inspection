import type { ApiErrorBody, ErrorCode } from '@qi/shared';
import type { ZodError } from 'zod';

type ErrorDetails = NonNullable<ApiErrorBody['error']['details']>;

/** An error that is safe to show to the client, with a fixed HTTP status and code. */
export class AppError extends Error {
  constructor(
    readonly status: number,
    readonly code: ErrorCode,
    message: string,
    readonly details?: ErrorDetails,
  ) {
    super(message);
    this.name = 'AppError';
  }

  toBody(): ApiErrorBody {
    return {
      error: {
        code: this.code,
        message: this.message,
        ...(this.details ? { details: this.details } : {}),
      },
    };
  }
}

export const unauthenticated = (message = 'Missing or unknown user') =>
  new AppError(401, 'UNAUTHENTICATED', message);

export const forbidden = (message = 'Your role is not allowed to do this') =>
  new AppError(403, 'FORBIDDEN', message);

export const notFound = (message = 'Not found') => new AppError(404, 'NOT_FOUND', message);

export const invalidFile = (message: string) => new AppError(400, 'INVALID_FILE', message);

export function validationError(error: ZodError, message = 'Invalid request'): AppError {
  const details = error.issues.map((issue) => ({
    field: issue.path.join('.') || '(root)',
    message: issue.message,
  }));
  return new AppError(400, 'VALIDATION_ERROR', message, details);
}
