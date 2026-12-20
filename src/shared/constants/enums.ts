/**
 * Allowed values for the enum-like text columns (enforced by DB CHECK
 * constraints and validated with Zod at the API boundary). Kept in one place so
 * schema, validation, and business logic never drift.
 */
export const ROLES = ['user', 'admin'] as const;
export type Role = (typeof ROLES)[number];

export const MEAL_CATEGORIES = ['Breakfast', 'Lunch', 'Dinner', 'Snacks'] as const;
export type MealCategory = (typeof MEAL_CATEGORIES)[number];

export const GENDERS = ['female', 'male', 'non_binary', 'prefer_not_to_say'] as const;
export type Gender = (typeof GENDERS)[number];

export const FITNESS_GOALS = ['lose', 'maintain', 'gain'] as const;
export type FitnessGoal = (typeof FITNESS_GOALS)[number];

export const UNIT_SYSTEMS = ['metric', 'imperial'] as const;
export type UnitSystem = (typeof UNIT_SYSTEMS)[number];

export const ACTIVITY_LEVELS = [
  'sedentary',
  'light',
  'moderate',
  'active',
  'very_active',
] as const;
export type ActivityLevel = (typeof ACTIVITY_LEVELS)[number];
