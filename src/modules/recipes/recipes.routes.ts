import { Router } from 'express';
import { z } from 'zod';
import type { Request, Response } from 'express';
import { asyncHandler } from '../../shared/http/asyncHandler.js';
import { authenticate } from '../../shared/middleware/authenticate.js';
import { validateBody } from '../../shared/middleware/validate.js';
import { sendSuccess } from '../../shared/http/response.js';
import { AppError } from '../../shared/errors/AppError.js';
import { recipesService } from './recipes.service.js';
import { serializeRecipe } from './recipes.types.js';
import {
  createRecipeSchema,
  updateRecipeSchema,
  listRecipesQuerySchema,
  type CreateRecipeInput,
  type UpdateRecipeInput,
} from './recipes.schemas.js';

const uuid = z.string().uuid();

function requireUserId(req: Request): string {
  if (!req.user) throw AppError.unauthorized();
  return req.user.id;
}
function idParam(req: Request): string {
  const r = uuid.safeParse(req.params.id);
  if (!r.success) throw AppError.notFound('Recipe not found');
  return r.data;
}

/** Recipe routes (mounted at /api/v1/recipes). */
export const recipesRouter = Router();
recipesRouter.use(authenticate);

recipesRouter.get(
  '/',
  asyncHandler(async (req: Request, res: Response) => {
    const userId = requireUserId(req);
    const q = listRecipesQuerySchema.parse(req.query);
    const { items, total, page, pageSize } = await recipesService.list(userId, q);
    sendSuccess(
      res,
      { items: items.map((r) => serializeRecipe(r, userId)) },
      { meta: { total, page, pageSize } },
    );
  }),
);

recipesRouter.post(
  '/',
  validateBody(createRecipeSchema),
  asyncHandler(async (req: Request, res: Response) => {
    const userId = requireUserId(req);
    const recipe = await recipesService.create(userId, req.body as CreateRecipeInput);
    sendSuccess(res, serializeRecipe(recipe, userId), { status: 201, message: 'Recipe created' });
  }),
);

recipesRouter.get(
  '/:id',
  asyncHandler(async (req: Request, res: Response) => {
    const userId = requireUserId(req);
    const recipe = await recipesService.getById(userId, idParam(req));
    sendSuccess(res, serializeRecipe(recipe, userId));
  }),
);

recipesRouter.put(
  '/:id',
  validateBody(updateRecipeSchema),
  asyncHandler(async (req: Request, res: Response) => {
    const userId = requireUserId(req);
    const recipe = await recipesService.update(userId, idParam(req), req.body as UpdateRecipeInput);
    sendSuccess(res, serializeRecipe(recipe, userId), { message: 'Recipe updated' });
  }),
);

recipesRouter.delete(
  '/:id',
  asyncHandler(async (req: Request, res: Response) => {
    await recipesService.remove(requireUserId(req), idParam(req));
    sendSuccess(res, null, { message: 'Recipe deleted' });
  }),
);
