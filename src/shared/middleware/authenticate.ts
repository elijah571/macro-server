import type { RequestHandler } from 'express';
import { asyncHandler } from '../http/asyncHandler.js';
import { AppError } from '../errors/AppError.js';
import { verifyAccessToken } from '../security/tokens.js';
import { prisma } from '../infrastructure/prisma.js';

/**
 * Authentication middleware (§5, §19).
 *
 * Validates the Bearer access token, then loads the user to confirm the account
 * still exists and is active (deactivated accounts are rejected even with a
 * valid, unexpired token — revocation-aware). Attaches `req.user`.
 */
export const authenticate: RequestHandler = asyncHandler(async (req, _res, next) => {
  const header = req.headers.authorization;
  if (!header || !header.startsWith('Bearer ')) {
    throw AppError.unauthorized('Missing or malformed Authorization header');
  }

  const payload = verifyAccessToken(header.slice('Bearer '.length).trim());

  const user = await prisma.user.findUnique({
    where: { id: payload.sub },
    select: { id: true, role: true, email: true, deactivatedAt: true },
  });

  if (!user || user.deactivatedAt) {
    throw AppError.unauthorized('Account not found or deactivated');
  }

  req.user = { id: user.id, role: user.role, email: user.email };
  next();
});
