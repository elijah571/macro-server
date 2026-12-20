import { z } from 'zod';
import {
  GENDERS,
  ACTIVITY_LEVELS,
  FITNESS_GOALS,
} from '../../shared/constants/enums.js';

/** Ad-hoc nutrition calculator input (not persisted). */
export const calculateSchema = z.object({
  weightKg: z.number().min(1).max(500),
  heightCm: z.number().min(50).max(300),
  age: z.number().int().min(13).max(120),
  gender: z.enum(GENDERS),
  activityLevel: z.enum(ACTIVITY_LEVELS),
  fitnessGoal: z.enum(FITNESS_GOALS),
});

export type CalculateInput = z.infer<typeof calculateSchema>;
