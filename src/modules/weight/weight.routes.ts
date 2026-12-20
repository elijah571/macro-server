import { Router } from 'express';
import { z } from 'zod';
import type { Request, Response } from 'express';
import { asyncHandler } from '../../shared/http/asyncHandler.js';
import { authenticate } from '../../shared/middleware/authenticate.js';
import { validateBody } from '../../shared/middleware/validate.js';
import { sendSuccess } from '../../shared/http/response.js';
import { AppError } from '../../shared/errors/AppError.js';
import { weightService, type CreateWeightInput } from './weight.service.js';

const createSchema = z.object({
  weightKg: z.number().min(1).max(500),
  measuredAt: z.coerce.date().optional(),
  note: z.string().trim().max(500).optional(),
});

const uuid = z.string().uuid();

function requireUserId(req: Request): string {
  if (!req.user) throw AppError.unauthorized();
  return req.user.id;
}

/** Weight tracking routes (mounted at /api/v1/weight). */
export const weightRouter = Router();
weightRouter.use(authenticate);

weightRouter.get(
  '/',
  asyncHandler(async (req: Request, res: Response) => {
    sendSuccess(res, { items: await weightService.list(requireUserId(req)) });
  }),
);

weightRouter.get(
  '/stats',
  asyncHandler(async (req: Request, res: Response) => {
    sendSuccess(res, await weightService.stats(requireUserId(req)));
  }),
);

weightRouter.post(
  '/',
  validateBody(createSchema),
  asyncHandler(async (req: Request, res: Response) => {
    const entry = await weightService.create(requireUserId(req), req.body as CreateWeightInput);
    sendSuccess(res, entry, { status: 201, message: 'Weight recorded' });
  }),
);

weightRouter.delete(
  '/:id',
  asyncHandler(async (req: Request, res: Response) => {
    const id = uuid.safeParse(req.params.id);
    if (!id.success) throw AppError.notFound('Weight entry not found');
    await weightService.remove(requireUserId(req), id.data);
    sendSuccess(res, null, { message: 'Weight entry removed' });
  }),
);
