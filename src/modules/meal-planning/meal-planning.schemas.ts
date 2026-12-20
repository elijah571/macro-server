import { z } from 'zod';
import { MEAL_CATEGORIES } from '../../shared/constants/enums.js';
import { isValidDateString } from '../../shared/utils/datetime.js';

const dateStr = z.string().refine(isValidDateString, 'date must be YYYY-MM-DD');

export const createPlanSchema = z.object({
  name: z.string().trim().min(1).max(200),
  startDate: dateStr,
});

export const addEntrySchema = z
  .object({
    date: dateStr,
    category: z.enum(MEAL_CATEGORIES),
    recipeId: z.string().uuid().optional(),
    mealId: z.string().uuid().optional(),
    servings: z.number().min(0.1).max(100).default(1),
  })
  .refine((v) => Boolean(v.recipeId) !== Boolean(v.mealId), 'Provide exactly one of recipeId or mealId');

export type CreatePlanInput = z.infer<typeof createPlanSchema>;
export type AddEntryInput = z.infer<typeof addEntrySchema>;
