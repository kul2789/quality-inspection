import type { z } from 'zod';
import { validationError } from './errors.js';

/** Parses untrusted input with a Zod schema, throwing a 400 VALIDATION_ERROR on failure. */
export function parseOrThrow<S extends z.ZodType>(schema: S, input: unknown): z.output<S> {
  const result = schema.safeParse(input);
  if (!result.success) throw validationError(result.error);
  return result.data;
}
