import rateLimit from 'express-rate-limit';
import { isTest } from '../../config/env.js';
import { sendError } from '../http/response.js';

/**
 * Stricter rate limiter for authentication endpoints (§19) — a first line of
 * defense against credential stuffing / brute force, layered on top of the
 * per-account lockout in the auth service. Keyed by IP.
 *
 * (Backed by the default in-memory store for now; Phase 12 swaps in Redis so
 * limits hold across instances.)
 */
export const authRateLimiter = rateLimit({
  windowMs: 15 * 60 * 1000, // 15 minutes
  max: 30,
  standardHeaders: true,
  legacyHeaders: false,
  skip: () => isTest,
  handler: (_req, res) => {
    sendError(res, 429, 'Too many authentication attempts, please try again later', [
      { message: 'Rate limit exceeded', code: 'TOO_MANY_REQUESTS' },
    ]);
  },
});
