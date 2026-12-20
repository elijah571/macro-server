import type { Prisma } from '@prisma/client';
import { prisma } from '../../shared/infrastructure/prisma.js';
import { AppError } from '../../shared/errors/AppError.js';
import { round } from '../../shared/utils/measurements.js';
import type { CreatePlanInput, AddEntryInput } from './meal-planning.schemas.js';

// Include shape for a plan with its entries and their linked recipe/meal nutrition.
const planInclude = {
  entries: {
    include: {
      recipe: { include: { ingredients: true } },
      meal: true,
    },
    orderBy: [{ date: 'asc' as const }],
  },
} satisfies Prisma.MealPlanInclude;

type PlanWithEntries = Prisma.MealPlanGetPayload<{ include: typeof planInclude }>;

function entryNutrition(entry: PlanWithEntries['entries'][number]): {
  calories: number;
  protein: number;
  carbs: number;
  fat: number;
} {
  const servings = entry.servings.toNumber();
  if (entry.meal) {
    return {
      calories: entry.meal.calories.toNumber() * servings,
      protein: entry.meal.protein.toNumber() * servings,
      carbs: entry.meal.carbs.toNumber() * servings,
      fat: entry.meal.fat.toNumber() * servings,
    };
  }
  if (entry.recipe) {
    const recipeServings = entry.recipe.servings || 1;
    const total = entry.recipe.ingredients.reduce(
      (acc, i) => {
        acc.calories += i.calories.toNumber();
        acc.protein += i.protein.toNumber();
        acc.carbs += i.carbs.toNumber();
        acc.fat += i.fat.toNumber();
        return acc;
      },
      { calories: 0, protein: 0, carbs: 0, fat: 0 },
    );
    // Recipe entry = `servings` portions of the recipe's per-serving nutrition.
    const factor = servings / recipeServings;
    return {
      calories: total.calories * factor,
      protein: total.protein * factor,
      carbs: total.carbs * factor,
      fat: total.fat * factor,
    };
  }
  return { calories: 0, protein: 0, carbs: 0, fat: 0 };
}

function serializePlan(plan: PlanWithEntries) {
  const entries = plan.entries.map((e) => {
    const nutrition = entryNutrition(e);
    return {
      id: e.id,
      date: e.date.toISOString().slice(0, 10),
      category: e.category,
      servings: e.servings.toNumber(),
      recipeId: e.recipeId,
      mealId: e.mealId,
      name: e.recipe?.name ?? e.meal?.name ?? 'Removed item',
      nutrition: {
        calories: round(nutrition.calories, 0),
        protein: round(nutrition.protein, 1),
        carbs: round(nutrition.carbs, 1),
        fat: round(nutrition.fat, 1),
      },
    };
  });

  // Planned calories per day.
  const perDay = new Map<string, number>();
  for (const e of entries) {
    perDay.set(e.date, (perDay.get(e.date) ?? 0) + e.nutrition.calories);
  }

  return {
    id: plan.id,
    name: plan.name,
    startDate: plan.startDate.toISOString().slice(0, 10),
    entries,
    plannedCaloriesPerDay: [...perDay.entries()].map(([date, calories]) => ({ date, calories })).sort((a, b) => a.date.localeCompare(b.date)),
    createdAt: plan.createdAt.toISOString(),
  };
}

export const mealPlanningService = {
  async listPlans(userId: string) {
    const plans = await prisma.mealPlan.findMany({
      where: { ownerId: userId },
      include: planInclude,
      orderBy: { startDate: 'desc' },
    });
    return plans.map(serializePlan);
  },

  async getPlan(userId: string, id: string) {
    const plan = await prisma.mealPlan.findUnique({ where: { id }, include: planInclude });
    if (!plan || plan.ownerId !== userId) throw AppError.notFound('Meal plan not found');
    return serializePlan(plan);
  },

  async createPlan(userId: string, input: CreatePlanInput) {
    const plan = await prisma.mealPlan.create({
      data: { ownerId: userId, name: input.name, startDate: new Date(`${input.startDate}T00:00:00Z`) },
      include: planInclude,
    });
    return serializePlan(plan);
  },

  async deletePlan(userId: string, id: string): Promise<void> {
    const plan = await prisma.mealPlan.findUnique({ where: { id } });
    if (!plan || plan.ownerId !== userId) throw AppError.notFound('Meal plan not found');
    await prisma.mealPlan.delete({ where: { id } });
  },

  async addEntry(userId: string, planId: string, input: AddEntryInput) {
    const plan = await prisma.mealPlan.findUnique({ where: { id: planId } });
    if (!plan || plan.ownerId !== userId) throw AppError.notFound('Meal plan not found');

    // Validate the linked recipe/meal is visible to the user (IDOR).
    if (input.recipeId) {
      const recipe = await prisma.recipe.findUnique({ where: { id: input.recipeId } });
      if (!recipe || (recipe.ownerId !== userId && !recipe.isPublic)) throw AppError.notFound('Recipe not found');
    }
    if (input.mealId) {
      const meal = await prisma.meal.findFirst({
        where: { id: input.mealId, OR: [{ ownerId: null }, { ownerId: userId }] },
      });
      if (!meal) throw AppError.notFound('Meal not found');
    }

    await prisma.mealPlanEntry.create({
      data: {
        mealPlanId: planId,
        date: new Date(`${input.date}T00:00:00Z`),
        category: input.category,
        recipeId: input.recipeId ?? null,
        mealId: input.mealId ?? null,
        servings: input.servings,
      },
    });
    return this.getPlan(userId, planId);
  },

  async removeEntry(userId: string, planId: string, entryId: string): Promise<void> {
    const plan = await prisma.mealPlan.findUnique({ where: { id: planId } });
    if (!plan || plan.ownerId !== userId) throw AppError.notFound('Meal plan not found');
    await prisma.mealPlanEntry.deleteMany({ where: { id: entryId, mealPlanId: planId } });
  },

  /** Aggregates recipe ingredients across the plan into a consolidated shopping list. */
  async shoppingList(userId: string, planId: string) {
    const plan = await prisma.mealPlan.findUnique({
      where: { id: planId },
      include: { entries: { include: { recipe: { include: { ingredients: true } } } } },
    });
    if (!plan || plan.ownerId !== userId) throw AppError.notFound('Meal plan not found');

    // Key by ingredient name + unit so like quantities combine.
    const items = new Map<string, { name: string; unit: string; amount: number }>();
    for (const entry of plan.entries) {
      if (!entry.recipe) continue;
      const factor = entry.servings.toNumber() / (entry.recipe.servings || 1);
      for (const ing of entry.recipe.ingredients) {
        const key = `${ing.name.toLowerCase()}|${ing.unit}`;
        const existing = items.get(key);
        const amount = ing.amount.toNumber() * factor;
        if (existing) existing.amount += amount;
        else items.set(key, { name: ing.name, unit: ing.unit, amount });
      }
    }
    return [...items.values()]
      .map((i) => ({ ...i, amount: round(i.amount, 2) }))
      .sort((a, b) => a.name.localeCompare(b.name));
  },
};
