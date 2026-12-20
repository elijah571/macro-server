import type { Meal } from '@prisma/client';
import type { MealCategory } from '../../shared/constants/enums.js';

/**
 * The flat meal shape consumed by the frontend (macro/src/data/meals.ts).
 * Decimal columns are converted to plain numbers here so JSON matches the
 * frontend's numeric `Meal` interface exactly.
 */
export interface MealView {
  id: string;
  name: string;
  description: string;
  calories: number;
  protein: number;
  carbs: number;
  fat: number;
  image: string;
  category: MealCategory;
  ingredients: string[];
  instructions: string[];
}

/** Extended nutrition fields available beyond the frontend's core shape. */
export interface MealDetailView extends MealView {
  fiber: number;
  sugar: number;
  sodiumMg: number;
  servingSize: number;
  servingUnit: string;
  brand: string | null;
  barcode: string | null;
  isCustom: boolean;
  createdAt: string;
}

function asStringArray(value: unknown): string[] {
  return Array.isArray(value) ? value.filter((v): v is string => typeof v === 'string') : [];
}

export function serializeMeal(meal: Meal): MealView {
  return {
    id: meal.id,
    name: meal.name,
    description: meal.description,
    calories: meal.calories.toNumber(),
    protein: meal.protein.toNumber(),
    carbs: meal.carbs.toNumber(),
    fat: meal.fat.toNumber(),
    image: meal.image,
    category: meal.category as MealCategory,
    ingredients: asStringArray(meal.ingredients),
    instructions: asStringArray(meal.instructions),
  };
}

export function serializeMealDetail(meal: Meal): MealDetailView {
  return {
    ...serializeMeal(meal),
    fiber: meal.fiber.toNumber(),
    sugar: meal.sugar.toNumber(),
    sodiumMg: meal.sodiumMg.toNumber(),
    servingSize: meal.servingSize.toNumber(),
    servingUnit: meal.servingUnit,
    brand: meal.brand,
    barcode: meal.barcode,
    isCustom: meal.ownerId !== null,
    createdAt: meal.createdAt.toISOString(),
  };
}
