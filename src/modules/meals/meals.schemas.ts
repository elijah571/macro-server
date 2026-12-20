import { z } from 'zod';
import { MEAL_CATEGORIES } from '../../shared/constants/enums.js';

const nutritionFields = {
  description: z.string().trim().max(2000).default(''),
  calories: z.number().positive().max(100000),
  protein: z.number().min(0).max(10000).default(0),
  carbs: z.number().min(0).max(10000).default(0),
  fat: z.number().min(0).max(10000).default(0),
  fiber: z.number().min(0).max(10000).default(0),
  sugar: z.number().min(0).max(10000).default(0),
  sodiumMg: z.number().min(0).max(100000).default(0),
  servingSize: z.number().positive().max(100000).default(100),
  servingUnit: z.string().trim().min(1).max(20).default('g'),
  image: z.string().trim().max(2048).default(''),
  brand: z.string().trim().max(120).optional(),
  barcode: z.string().trim().max(64).optional(),
  ingredients: z.array(z.string().trim().min(1).max(300)).max(100).default([]),
  instructions: z.array(z.string().trim().min(1).max(1000)).max(100).default([]),
};

export const createMealSchema = z.object({
  name: z.string().trim().min(1).max(200),
  category: z.enum(MEAL_CATEGORIES),
  ...nutritionFields,
});

// Update: everything optional; no defaults so omitted fields are left unchanged.
export const updateMealSchema = z
  .object({
    name: z.string().trim().min(1).max(200),
    category: z.enum(MEAL_CATEGORIES),
    description: z.string().trim().max(2000),
    calories: z.number().positive().max(100000),
    protein: z.number().min(0).max(10000),
    carbs: z.number().min(0).max(10000),
    fat: z.number().min(0).max(10000),
    fiber: z.number().min(0).max(10000),
    sugar: z.number().min(0).max(10000),
    sodiumMg: z.number().min(0).max(100000),
    servingSize: z.number().positive().max(100000),
    servingUnit: z.string().trim().min(1).max(20),
    image: z.string().trim().max(2048),
    brand: z.string().trim().max(120).nullable(),
    barcode: z.string().trim().max(64).nullable(),
    ingredients: z.array(z.string().trim().min(1).max(300)).max(100),
    instructions: z.array(z.string().trim().min(1).max(1000)).max(100),
  })
  .partial()
  .strict()
  .refine((v) => Object.keys(v).length > 0, 'At least one field must be provided');

export const listMealsQuerySchema = z.object({
  search: z.string().trim().max(200).optional(),
  category: z.enum(MEAL_CATEGORIES).optional(),
  scope: z.enum(['all', 'mine', 'global']).default('all'),
  page: z.coerce.number().int().min(1).default(1),
  pageSize: z.coerce.number().int().min(1).max(100).default(50),
});

export const barcodeParamSchema = z.object({
  barcode: z.string().trim().min(1).max(64),
});

export type CreateMealInput = z.infer<typeof createMealSchema>;
export type UpdateMealInput = z.infer<typeof updateMealSchema>;
export type ListMealsQuery = z.infer<typeof listMealsQuerySchema>;
