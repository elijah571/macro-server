import type { RequestHandler } from 'express';
import type { ZodType } from 'zod';

/**
 * Request validation middleware (§18, §19).
 *
 * Parses and COERCES the request body against a Zod schema, replacing req.body
 * with the typed, sanitized result. A parse failure throws a ZodError, which the
 * central error handler renders as a 400 with field-level messages.
 *
 * Note: in Express 5, req.query and req.params are read-only getters, so query/
 * param validation (added in later phases) stores results on req.validated
 * rather than reassigning. Body reassignment is supported and used here.
 */
export function validateBody(schema: ZodType): RequestHandler {
  return (req, _res, next) => {
    req.body = schema.parse(req.body);
    next();
  };
}
