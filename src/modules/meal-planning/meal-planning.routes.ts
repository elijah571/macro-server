import { Router } from 'express';
import { z } from 'zod';
import type { Request, Response } from 'express';
import { asyncHandler } from '../../shared/http/asyncHandler.js';
import { authenticate } from '../../shared/middleware/authenticate.js';
import { validateBody } from '../../shared/middleware/validate.js';
import { sendSuccess } from '../../shared/http/response.js';
import { AppError } from '../../shared/errors/AppError.js';
import { mealPlanningService } from './meal-planning.service.js';
import { createPlanSchema, addEntrySchema, type CreatePlanInput, type AddEntryInput } from './meal-planning.schemas.js';

const uuid = z.string().uuid();

function requireUserId(req: Request): string {
  if (!req.user) throw AppError.unauthorized();
  return req.user.id;
}
function param(req: Request, key: string, label: string): string {
  const r = uuid.safeParse(req.params[key]);
  if (!r.success) throw AppError.notFound(`${label} not found`);
  return r.data;
}

/** Meal planning routes (mounted at /api/v1/meal-plans). */
export const mealPlanningRouter = Router();
mealPlanningRouter.use(authenticate);

mealPlanningRouter.get(
  '/',
  asyncHandler(async (req: Request, res: Response) => {
    sendSuccess(res, { items: await mealPlanningService.listPlans(requireUserId(req)) });
  }),
);

mealPlanningRouter.post(
  '/',
  validateBody(createPlanSchema),
  asyncHandler(async (req: Request, res: Response) => {
    const plan = await mealPlanningService.createPlan(requireUserId(req), req.body as CreatePlanInput);
    sendSuccess(res, plan, { status: 201, message: 'Meal plan created' });
  }),
);

mealPlanningRouter.get(
  '/:id',
  asyncHandler(async (req: Request, res: Response) => {
    sendSuccess(res, await mealPlanningService.getPlan(requireUserId(req), param(req, 'id', 'Meal plan')));
  }),
);

mealPlanningRouter.delete(
  '/:id',
  asyncHandler(async (req: Request, res: Response) => {
    await mealPlanningService.deletePlan(requireUserId(req), param(req, 'id', 'Meal plan'));
    sendSuccess(res, null, { message: 'Meal plan deleted' });
  }),
);

mealPlanningRouter.post(
  '/:id/entries',
  validateBody(addEntrySchema),
  asyncHandler(async (req: Request, res: Response) => {
    const plan = await mealPlanningService.addEntry(requireUserId(req), param(req, 'id', 'Meal plan'), req.body as AddEntryInput);
    sendSuccess(res, plan, { status: 201, message: 'Added to meal plan' });
  }),
);

mealPlanningRouter.delete(
  '/:id/entries/:entryId',
  asyncHandler(async (req: Request, res: Response) => {
    await mealPlanningService.removeEntry(
      requireUserId(req),
      param(req, 'id', 'Meal plan'),
      param(req, 'entryId', 'Entry'),
    );
    sendSuccess(res, null, { message: 'Removed from meal plan' });
  }),
);

mealPlanningRouter.get(
  '/:id/shopping-list',
  asyncHandler(async (req: Request, res: Response) => {
    const items = await mealPlanningService.shoppingList(requireUserId(req), param(req, 'id', 'Meal plan'));
    sendSuccess(res, { items });
  }),
);
