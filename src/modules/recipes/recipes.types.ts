import type { Recipe, RecipeIngredient } from '@prisma/client';
import { round } from '../../shared/utils/measurements.js';

type RecipeWithIngredients = Recipe & { ingredients: RecipeIngredient[] };

export interface RecipeIngredientView {
  id: string;
  name: string;
  amount: number;
  unit: string;
  calories: number;
  protein: number;
  carbs: number;
  fat: number;
}

export interface RecipeView {
  id: string;
  name: string;
  description: string;
  category: string | null;
  servings: number;
  image: string;
  instructions: string[];
  isPublic: boolean;
  isOwner: boolean;
  ingredients: RecipeIngredientView[];
  nutrition: {
    total: { calories: number; protein: number; carbs: number; fat: number };
    perServing: { calories: number; protein: number; carbs: number; fat: number };
  };
  createdAt: string;
  updatedAt: string;
}

function asStringArray(value: unknown): string[] {
  return Array.isArray(value) ? value.filter((v): v is string => typeof v === 'string') : [];
}

/**
 * Recipe nutrition is computed server-side (Rule 10) by summing ingredient
 * macros, then dividing by servings for per-serving values.
 */
export function serializeRecipe(recipe: RecipeWithIngredients, viewerId: string): RecipeView {
  const total = recipe.ingredients.reduce(
    (acc, i) => {
      acc.calories += i.calories.toNumber();
      acc.protein += i.protein.toNumber();
      acc.carbs += i.carbs.toNumber();
      acc.fat += i.fat.toNumber();
      return acc;
    },
    { calories: 0, protein: 0, carbs: 0, fat: 0 },
  );

  const servings = recipe.servings || 1;
  const perServing = {
    calories: round(total.calories / servings, 1),
    protein: round(total.protein / servings, 1),
    carbs: round(total.carbs / servings, 1),
    fat: round(total.fat / servings, 1),
  };

  return {
    id: recipe.id,
    name: recipe.name,
    description: recipe.description,
    category: recipe.category,
    servings: recipe.servings,
    image: recipe.image,
    instructions: asStringArray(recipe.instructions),
    isPublic: recipe.isPublic,
    isOwner: recipe.ownerId === viewerId,
    ingredients: recipe.ingredients
      .sort((a, b) => a.position - b.position)
      .map((i) => ({
        id: i.id,
        name: i.name,
        amount: i.amount.toNumber(),
        unit: i.unit,
        calories: i.calories.toNumber(),
        protein: i.protein.toNumber(),
        carbs: i.carbs.toNumber(),
        fat: i.fat.toNumber(),
      })),
    nutrition: {
      total: {
        calories: round(total.calories, 1),
        protein: round(total.protein, 1),
        carbs: round(total.carbs, 1),
        fat: round(total.fat, 1),
      },
      perServing,
    },
    createdAt: recipe.createdAt.toISOString(),
    updatedAt: recipe.updatedAt.toISOString(),
  };
}
