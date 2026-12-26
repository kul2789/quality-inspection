import type { ErrorRequestHandler, RequestHandler } from 'express';
import type { Logger } from '../lib/logger.js';
import { AppError, notFound } from './errors.js';

export const notFoundHandler: RequestHandler = (req, _res, next) => {
  next(notFound(`Route ${req.method} ${req.path} not found`));
};

/**
 * Last middleware in the chain. Known errors map to their status/code;
 * everything else becomes a generic 500 so internals never leak to the client.
 */
export function errorHandler(logger: Logger): ErrorRequestHandler {
  return (err, _req, res, _next) => {
    if (err instanceof AppError) {
      res.status(err.status).json(err.toBody());
      return;
    }

    // express.json() failures
    const bodyError = bodyParserErrorType(err);
    if (bodyError) {
      const message =
        bodyError === 'entity.too.large' ? 'Request body is too large' : 'Malformed JSON body';
      res.status(400).json(new AppError(400, 'VALIDATION_ERROR', message).toBody());
      return;
    }

    logger.error({ err }, 'Unhandled error');
    res
      .status(500)
      .json(new AppError(500, 'INTERNAL_ERROR', 'Something went wrong, please try again').toBody());
  };
}

function bodyParserErrorType(err: unknown): string | null {
  if (typeof err !== 'object' || err === null || !('type' in err)) return null;
  const type = (err as { type: unknown }).type;
  return type === 'entity.parse.failed' || type === 'entity.too.large' ? type : null;
}
