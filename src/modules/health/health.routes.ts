import { Router } from 'express';
import { asyncHandler } from '../../shared/http/asyncHandler.js';
import { liveness, readiness } from './health.controller.js';

/**
 * Health routes are mounted OUTSIDE the /api/v1 prefix (at the root) so load
 * balancers and orchestrators can probe them without version coupling.
 */
export const healthRouter = Router();

healthRouter.get('/health', liveness);
healthRouter.get('/health/live', liveness);
healthRouter.get('/health/ready', asyncHandler(readiness));
