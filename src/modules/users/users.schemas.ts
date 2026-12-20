import { z } from 'zod';
import {
  GENDERS,
  FITNESS_GOALS,
  UNIT_SYSTEMS,
  ACTIVITY_LEVELS,
} from '../../shared/constants/enums.js';

/** Validates an IANA timezone string (e.g. "Europe/London"). */
const timezone = z.string().refine((tz) => {
  try {
    Intl.DateTimeFormat(undefined, { timeZone: tz });
    return true;
  } catch {
    return false;
  }
}, 'Invalid IANA timezone');

const stringList = z
  .array(z.string().trim().min(1).max(60))
  .max(50)
  // De-duplicate case-insensitively while preserving order.
  .transform((items) => {
    const seen = new Set<string>();
    return items.filter((i) => {
      const key = i.toLowerCase();
      if (seen.has(key)) return false;
      seen.add(key);
      return true;
    });
  });

/**
 * Profile update — all fields optional (partial update). Only whitelisted
 * fields are accepted, protecting against mass assignment (§19): role, email,
 * password, goals, and lockout state can NEVER be changed here. Calorie/water
 * goals are managed via /settings; macro targets via the nutrition engine.
 *
 * Measurements are accepted in canonical metric (heightCm, weightKg); clients
 * convert from imperial before sending (see shared/utils/measurements).
 */
export const updateProfileSchema = z
  .object({
    name: z.string().trim().min(1).max(100),
    dateOfBirth: z.coerce
      .date()
      .refine((d) => d <= new Date(), 'Date of birth must be in the past')
      .refine((d) => {
        const age = (Date.now() - d.getTime()) / (365.25 * 24 * 3600 * 1000);
        return age >= 13 && age <= 120;
      }, 'Age must be between 13 and 120'),
    gender: z.enum(GENDERS),
    heightCm: z.number().min(50).max(300),
    weightKg: z.number().min(1).max(500),
    activityLevel: z.enum(ACTIVITY_LEVELS),
    fitnessGoal: z.enum(FITNESS_GOALS),
    unitSystem: z.enum(UNIT_SYSTEMS),
    dietaryPreferences: stringList,
    foodAllergies: stringList,
    timezone,
    preferredLanguage: z.string().trim().min(2).max(10),
  })
  .partial()
  .strict();

export const updateSettingsSchema = z
  .object({
    dailyCalorieGoal: z.number().int().min(500).max(10000),
    waterGoalMl: z.number().int().min(250).max(10000),
  })
  .partial()
  .strict()
  .refine((v) => Object.keys(v).length > 0, 'At least one setting must be provided');

/** Destructive account actions require re-entering the password. */
export const confirmPasswordSchema = z.object({
  password: z.string().min(1, 'Password is required').max(128),
});

export type UpdateProfileInput = z.infer<typeof updateProfileSchema>;
export type UpdateSettingsInput = z.infer<typeof updateSettingsSchema>;
export type ConfirmPasswordInput = z.infer<typeof confirmPasswordSchema>;
