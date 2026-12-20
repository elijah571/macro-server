import { randomUUID } from 'node:crypto';
import type { RequestHandler } from 'express';

/**
 * Correlation ID middleware (§23).
 *
 * Reuses an inbound `x-request-id` when present (so a reverse proxy / client
 * trace carries through), otherwise generates one. The id is attached to the
 * request, echoed on the response header, and picked up by pino-http so every
 * log line for a request shares the same id.
 */
export const requestId: RequestHandler = (req, res, next) => {
  const incoming = req.headers['x-request-id'];
  const id = (Array.isArray(incoming) ? incoming[0] : incoming) || randomUUID();
  req.id = id;
  res.setHeader('x-request-id', id);
  next();
};
