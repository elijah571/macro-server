import type { Meal, Prisma } from '@prisma/client';
import { prisma } from '../../shared/infrastructure/prisma.js';
import { AppError } from '../../shared/errors/AppError.js';
import type { CreateMealInput, UpdateMealInput, ListMealsQuery } from './meals.schemas.js';

/** A meal is visible to a user if it is global (ownerId null) or owned by them. */
function visibilityFilter(userId: string): Prisma.MealWhereInput {
  return { OR: [{ ownerId: null }, { ownerId: userId }] };
}

export interface PaginatedMeals {
  items: Meal[];
  total: number;
  page: number;
  pageSize: number;
}

export const mealsService = {
  async list(userId: string, query: ListMealsQuery): Promise<PaginatedMeals> {
    const where: Prisma.MealWhereInput = {};

    if (query.scope === 'mine') where.ownerId = userId;
    else if (query.scope === 'global') where.ownerId = null;
    else Object.assign(where, visibilityFilter(userId));

    if (query.category) where.category = query.category;
    if (query.search) {
      where.AND = [
        {
          OR: [
            { name: { contains: query.search, mode: 'insensitive' } },
            { description: { contains: query.search, mode: 'insensitive' } },
            { brand: { contains: query.search, mode: 'insensitive' } },
          ],
        },
      ];
      // Best-effort search-history capture (§8).
      void prisma.mealSearchHistory
        .create({ data: { userId, query: query.search } })
        .catch(() => undefined);
    }

    const [items, total] = await prisma.$transaction([
      prisma.meal.findMany({
        where,
        orderBy: [{ name: 'asc' }],
        skip: (query.page - 1) * query.pageSize,
        take: query.pageSize,
      }),
      prisma.meal.count({ where }),
    ]);

    return { items, total, page: query.page, pageSize: query.pageSize };
  },

  async getById(userId: string, id: string): Promise<Meal> {
    const meal = await prisma.meal.findFirst({ where: { id, ...visibilityFilter(userId) } });
    if (!meal) throw AppError.notFound('Meal not found');
    return meal;
  },

  async getByBarcode(userId: string, barcode: string): Promise<Meal> {
    const meal = await prisma.meal.findFirst({ where: { barcode, ...visibilityFilter(userId) } });
    if (!meal) throw AppError.notFound('No meal found for that barcode');
    return meal;
  },

  create(userId: string, input: CreateMealInput): Promise<Meal> {
    const data = { ...input, ownerId: userId } as Prisma.MealUncheckedCreateInput;
    return prisma.meal.create({ data });
  },

  /** Updates a meal the user owns. Global meals are read-only for regular users. */
  async update(userId: string, id: string, input: UpdateMealInput): Promise<Meal> {
    const meal = await prisma.meal.findUnique({ where: { id } });
    if (!meal) throw AppError.notFound('Meal not found');
    if (meal.ownerId !== userId) {
      throw AppError.forbidden('You can only edit meals you created');
    }
    return prisma.meal.update({ where: { id }, data: input as Prisma.MealUpdateInput });
  },

  async remove(userId: string, id: string): Promise<void> {
    const meal = await prisma.meal.findUnique({ where: { id } });
    if (!meal) throw AppError.notFound('Meal not found');
    if (meal.ownerId !== userId) {
      throw AppError.forbidden('You can only delete meals you created');
    }
    await prisma.meal.delete({ where: { id } });
  },

  // --- Favorites (§8) ---

  async listFavorites(userId: string): Promise<Meal[]> {
    const favorites = await prisma.favoriteMeal.findMany({
      where: { userId },
      include: { meal: true },
      orderBy: { createdAt: 'desc' },
    });
    return favorites.map((f) => f.meal);
  },

  async addFavorite(userId: string, mealId: string): Promise<void> {
    // Ensure the meal is visible to the user before favoriting (IDOR).
    await this.getById(userId, mealId);
    await prisma.favoriteMeal.upsert({
      where: { userId_mealId: { userId, mealId } },
      create: { userId, mealId },
      update: {},
    });
  },

  async removeFavorite(userId: string, mealId: string): Promise<void> {
    await prisma.favoriteMeal
      .delete({ where: { userId_mealId: { userId, mealId } } })
      .catch(() => undefined); // idempotent
  },

  async recentSearches(userId: string, limit = 10): Promise<string[]> {
    const rows = await prisma.mealSearchHistory.findMany({
      where: { userId },
      orderBy: { createdAt: 'desc' },
      take: limit,
      select: { query: true },
    });
    // De-duplicate preserving recency order.
    return [...new Set(rows.map((r) => r.query))];
  },
};
