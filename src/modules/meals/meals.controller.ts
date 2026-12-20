import type { Request, Response } from 'express';
import { z } from 'zod';
import { sendSuccess } from '../../shared/http/response.js';
import { AppError } from '../../shared/errors/AppError.js';
import { mealsService } from './meals.service.js';
import { serializeMeal, serializeMealDetail } from './meals.types.js';
import { listMealsQuerySchema, type CreateMealInput, type UpdateMealInput } from './meals.schemas.js';

const uuid = z.string().uuid();

function requireUserId(req: Request): string {
  if (!req.user) throw AppError.unauthorized();
  return req.user.id;
}

/** Validates a UUID path param; an invalid id is treated as "not found". */
function idParam(req: Request, key = 'id'): string {
  const result = uuid.safeParse(req.params[key]);
  if (!result.success) throw AppError.notFound('Meal not found');
  return result.data;
}

export const mealsController = {
  async list(req: Request, res: Response): Promise<void> {
    const query = listMealsQuerySchema.parse(req.query);
    const { items, total, page, pageSize } = await mealsService.list(requireUserId(req), query);
    sendSuccess(
      res,
      { items: items.map(serializeMeal) },
      { meta: { total, page, pageSize, totalPages: Math.ceil(total / pageSize) } },
    );
  },

  async getById(req: Request, res: Response): Promise<void> {
    const meal = await mealsService.getById(requireUserId(req), idParam(req));
    sendSuccess(res, serializeMealDetail(meal));
  },

  async getByBarcode(req: Request, res: Response): Promise<void> {
    const meal = await mealsService.getByBarcode(requireUserId(req), String(req.params.barcode ?? ''));
    sendSuccess(res, serializeMealDetail(meal));
  },

  async create(req: Request, res: Response): Promise<void> {
    const meal = await mealsService.create(requireUserId(req), req.body as CreateMealInput);
    sendSuccess(res, serializeMealDetail(meal), { status: 201, message: 'Meal created' });
  },

  async update(req: Request, res: Response): Promise<void> {
    const meal = await mealsService.update(requireUserId(req), idParam(req), req.body as UpdateMealInput);
    sendSuccess(res, serializeMealDetail(meal), { message: 'Meal updated' });
  },

  async remove(req: Request, res: Response): Promise<void> {
    await mealsService.remove(requireUserId(req), idParam(req));
    sendSuccess(res, null, { message: 'Meal deleted' });
  },

  async listFavorites(req: Request, res: Response): Promise<void> {
    const meals = await mealsService.listFavorites(requireUserId(req));
    sendSuccess(res, { items: meals.map(serializeMeal) });
  },

  async addFavorite(req: Request, res: Response): Promise<void> {
    await mealsService.addFavorite(requireUserId(req), idParam(req));
    sendSuccess(res, null, { message: 'Added to favorites' });
  },

  async removeFavorite(req: Request, res: Response): Promise<void> {
    await mealsService.removeFavorite(requireUserId(req), idParam(req));
    sendSuccess(res, null, { message: 'Removed from favorites' });
  },

  async recentSearches(req: Request, res: Response): Promise<void> {
    const searches = await mealsService.recentSearches(requireUserId(req));
    sendSuccess(res, { searches });
  },
};
