import { Router } from 'express';
import { z } from 'zod';
import type { Request, Response } from 'express';
import { asyncHandler } from '../../shared/http/asyncHandler.js';
import { authenticate } from '../../shared/middleware/authenticate.js';
import { validateBody } from '../../shared/middleware/validate.js';
import { sendSuccess } from '../../shared/http/response.js';
import { AppError } from '../../shared/errors/AppError.js';
import { waterService } from './water.service.js';

const amountSchema = z.object({ amountMl: z.number().int().min(0).max(30000) });
const deltaSchema = z.object({ amountMl: z.number().int().min(-30000).max(30000) });

function requireUserId(req: Request): string {
  if (!req.user) throw AppError.unauthorized();
  return req.user.id;
}

/** Hydration routes (mounted at /api/v1/water). */
export const waterRouter = Router();
waterRouter.use(authenticate);

waterRouter.get(
  '/today',
  asyncHandler(async (req: Request, res: Response) => {
    sendSuccess(res, await waterService.getToday(requireUserId(req)));
  }),
);

waterRouter.put(
  '/today',
  validateBody(amountSchema),
  asyncHandler(async (req: Request, res: Response) => {
    const { amountMl } = req.body as { amountMl: number };
    sendSuccess(res, await waterService.setToday(requireUserId(req), amountMl), {
      message: 'Hydration updated',
    });
  }),
);

waterRouter.post(
  '/today/add',
  validateBody(deltaSchema),
  asyncHandler(async (req: Request, res: Response) => {
    const { amountMl } = req.body as { amountMl: number };
    sendSuccess(res, await waterService.addToday(requireUserId(req), amountMl), {
      message: 'Hydration updated',
    });
  }),
);

waterRouter.get(
  '/history',
  asyncHandler(async (req: Request, res: Response) => {
    sendSuccess(res, { items: await waterService.history(requireUserId(req)) });
  }),
);
