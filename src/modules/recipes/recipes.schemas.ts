import { z } from 'zod';

const ingredient = z.object({
  name: z.string().trim().min(1).max(200),
  amount: z.number().min(0).max(100000).default(0),
  unit: z.string().trim().min(1).max(20).default('g'),
  calories: z.number().min(0).max(100000).default(0),
  protein: z.number().min(0).max(10000).default(0),
  carbs: z.number().min(0).max(10000).default(0),
  fat: z.number().min(0).max(10000).default(0),
});

export const createRecipeSchema = z.object({
  name: z.string().trim().min(1).max(200),
  description: z.string().trim().max(5000).default(''),
  category: z.string().trim().max(60).optional(),
  servings: z.number().int().min(1).max(100).default(1),
  image: z.string().trim().max(2048).default(''),
  instructions: z.array(z.string().trim().min(1).max(2000)).max(100).default([]),
  isPublic: z.boolean().default(false),
  ingredients: z.array(ingredient).max(100).default([]),
});

export const updateRecipeSchema = z
  .object({
    name: z.string().trim().min(1).max(200),
    description: z.string().trim().max(5000),
    category: z.string().trim().max(60).nullable(),
    servings: z.number().int().min(1).max(100),
    image: z.string().trim().max(2048),
    instructions: z.array(z.string().trim().min(1).max(2000)).max(100),
    isPublic: z.boolean(),
    ingredients: z.array(ingredient).max(100),
  })
  .partial()
  .refine((v) => Object.keys(v).length > 0, 'At least one field must be provided');

export const listRecipesQuerySchema = z.object({
  search: z.string().trim().max(200).optional(),
  scope: z.enum(['mine', 'public', 'all']).default('all'),
  page: z.coerce.number().int().min(1).default(1),
  pageSize: z.coerce.number().int().min(1).max(100).default(25),
});

export type CreateRecipeInput = z.infer<typeof createRecipeSchema>;
export type UpdateRecipeInput = z.infer<typeof updateRecipeSchema>;
export type ListRecipesQuery = z.infer<typeof listRecipesQuerySchema>;
