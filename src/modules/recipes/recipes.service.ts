import type { Prisma, Recipe, RecipeIngredient } from '@prisma/client';
import { prisma } from '../../shared/infrastructure/prisma.js';
import { AppError } from '../../shared/errors/AppError.js';
import type { CreateRecipeInput, UpdateRecipeInput, ListRecipesQuery } from './recipes.schemas.js';

type RecipeFull = Recipe & { ingredients: RecipeIngredient[] };

function ingredientRows(ingredients: CreateRecipeInput['ingredients']): Prisma.RecipeIngredientCreateManyRecipeInput[] {
  return ingredients.map((i, position) => ({ ...i, position }));
}

export const recipesService = {
  async list(userId: string, query: ListRecipesQuery): Promise<{ items: RecipeFull[]; total: number; page: number; pageSize: number }> {
    const where: Prisma.RecipeWhereInput = {};
    if (query.scope === 'mine') where.ownerId = userId;
    else if (query.scope === 'public') where.isPublic = true;
    else where.OR = [{ ownerId: userId }, { isPublic: true }];

    if (query.search) {
      where.AND = [
        {
          OR: [
            { name: { contains: query.search, mode: 'insensitive' } },
            { description: { contains: query.search, mode: 'insensitive' } },
          ],
        },
      ];
    }

    const [items, total] = await prisma.$transaction([
      prisma.recipe.findMany({
        where,
        include: { ingredients: true },
        orderBy: { createdAt: 'desc' },
        skip: (query.page - 1) * query.pageSize,
        take: query.pageSize,
      }),
      prisma.recipe.count({ where }),
    ]);
    return { items, total, page: query.page, pageSize: query.pageSize };
  },

  async getById(userId: string, id: string): Promise<RecipeFull> {
    const recipe = await prisma.recipe.findUnique({ where: { id }, include: { ingredients: true } });
    if (!recipe || (recipe.ownerId !== userId && !recipe.isPublic)) {
      throw AppError.notFound('Recipe not found');
    }
    return recipe;
  },

  async create(userId: string, input: CreateRecipeInput): Promise<RecipeFull> {
    const { ingredients, category, ...rest } = input;
    return prisma.recipe.create({
      data: {
        ...rest,
        category: category ?? null,
        ownerId: userId,
        ingredients: { createMany: { data: ingredientRows(ingredients) } },
      },
      include: { ingredients: true },
    });
  },

  async update(userId: string, id: string, input: UpdateRecipeInput): Promise<RecipeFull> {
    const recipe = await prisma.recipe.findUnique({ where: { id } });
    if (!recipe) throw AppError.notFound('Recipe not found');
    if (recipe.ownerId !== userId) throw AppError.forbidden('You can only edit your own recipes');

    const { ingredients, ...rest } = input;
    return prisma.$transaction(async (tx) => {
      await tx.recipe.update({ where: { id }, data: rest as Prisma.RecipeUpdateInput });
      // Ingredients are replaced wholesale when provided (simplest correct model).
      if (ingredients) {
        await tx.recipeIngredient.deleteMany({ where: { recipeId: id } });
        await tx.recipeIngredient.createMany({
          data: ingredients.map((i, position) => ({ ...i, recipeId: id, position })),
        });
      }
      return tx.recipe.findUniqueOrThrow({ where: { id }, include: { ingredients: true } });
    });
  },

  async remove(userId: string, id: string): Promise<void> {
    const recipe = await prisma.recipe.findUnique({ where: { id } });
    if (!recipe) throw AppError.notFound('Recipe not found');
    if (recipe.ownerId !== userId) throw AppError.forbidden('You can only delete your own recipes');
    await prisma.recipe.delete({ where: { id } });
  },
};
