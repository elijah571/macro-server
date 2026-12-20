import { Router } from 'express';
import { z } from 'zod';
import type { Request, Response } from 'express';
import { asyncHandler } from '../../shared/http/asyncHandler.js';
import { authenticate } from '../../shared/middleware/authenticate.js';
import { sendSuccess } from '../../shared/http/response.js';
import { AppError } from '../../shared/errors/AppError.js';
import { analyticsService } from './analytics.service.js';

const daysSchema = z.coerce.number().int().min(1).max(365);

function requireUserId(req: Request): string {
  if (!req.user) throw AppError.unauthorized();
  return req.user.id;
}

/** Dashboard & analytics routes (mounted at /api/v1/analytics). */
export const analyticsRouter = Router();
analyticsRouter.use(authenticate);

analyticsRouter.get(
  '/dashboard',
  asyncHandler(async (req: Request, res: Response) => {
    sendSuccess(res, await analyticsService.dashboard(requireUserId(req)));
  }),
);

analyticsRouter.get(
  '/weekly',
  asyncHandler(async (req: Request, res: Response) => {
    sendSuccess(res, await analyticsService.range(requireUserId(req), 7));
  }),
);

analyticsRouter.get(
  '/monthly',
  asyncHandler(async (req: Request, res: Response) => {
    sendSuccess(res, await analyticsService.range(requireUserId(req), 30));
  }),
);

analyticsRouter.get(
  '/range',
  asyncHandler(async (req: Request, res: Response) => {
    const days = daysSchema.parse(req.query.days ?? 7);
    sendSuccess(res, await analyticsService.range(requireUserId(req), days));
  }),
);

analyticsRouter.get(
  '/trends',
  asyncHandler(async (req: Request, res: Response) => {
    sendSuccess(res, await analyticsService.trends(requireUserId(req)));
  }),
);
