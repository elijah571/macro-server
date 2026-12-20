import type { RequestHandler } from 'express';
import { AppError } from '../errors/AppError.js';
import type { Role } from '../constants/enums.js';

/**
 * Role-based access control (§5, §17, §19).
 *
 * Must run AFTER `authenticate`. Rejects principals whose role is not in the
 * allowed set with 403. Admin-only routes use `requireRole('admin')`.
 */
export function requireRole(...roles: Role[]): RequestHandler {
  return (req, _res, next) => {
    if (!req.user) throw AppError.unauthorized();
    if (!roles.includes(req.user.role as Role)) {
      throw AppError.forbidden('Insufficient permissions');
    }
    next();
  };
}
