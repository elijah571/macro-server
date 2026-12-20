import rateLimit from 'express-rate-limit';
import { env } from '../../config/env.js';
import { sendError } from '../http/response.js';

/**
 * Global API rate limiter (§19). Stricter, auth-specific limiters are added in
 * Phase 3. Uses the standardized error envelope on rejection.
 *
 * NOTE: the default in-memory store is per-process; Phase 12 swaps in a Redis
 * store so limits hold across multiple instances.
 */
export const globalRateLimiter = rateLimit({
  windowMs: env.RATE_LIMIT_WINDOW_MS,
  max: env.RATE_LIMIT_MAX,
  standardHeaders: true,
  legacyHeaders: false,
  handler: (_req, res) => {
    sendError(res, 429, 'Too many requests, please try again later', [
      { message: 'Rate limit exceeded', code: 'TOO_MANY_REQUESTS' },
    ]);
  },
});
