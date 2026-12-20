import { Router } from 'express';
import { asyncHandler } from '../../shared/http/asyncHandler.js';
import { authenticate } from '../../shared/middleware/authenticate.js';
import { validateBody } from '../../shared/middleware/validate.js';
import { mealsController } from './meals.controller.js';
import { createMealSchema, updateMealSchema } from './meals.schemas.js';

/**
 * Meal (food catalog) routes, mounted at /api/v1/meals. Static sub-paths are
 * registered before the dynamic `/:id` so they are not shadowed by it.
 */
export const mealsRouter = Router();

mealsRouter.use(authenticate);

mealsRouter.get('/', asyncHandler(mealsController.list));
mealsRouter.get('/favorites', asyncHandler(mealsController.listFavorites));
mealsRouter.get('/recent-searches', asyncHandler(mealsController.recentSearches));
mealsRouter.get('/barcode/:barcode', asyncHandler(mealsController.getByBarcode));

mealsRouter.post('/', validateBody(createMealSchema), asyncHandler(mealsController.create));

mealsRouter.get('/:id', asyncHandler(mealsController.getById));
mealsRouter.put('/:id', validateBody(updateMealSchema), asyncHandler(mealsController.update));
mealsRouter.delete('/:id', asyncHandler(mealsController.remove));

mealsRouter.post('/:id/favorite', asyncHandler(mealsController.addFavorite));
mealsRouter.delete('/:id/favorite', asyncHandler(mealsController.removeFavorite));
