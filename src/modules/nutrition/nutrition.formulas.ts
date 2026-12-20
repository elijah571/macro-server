import type { ActivityLevel, FitnessGoal, Gender } from '../../shared/constants/enums.js';
import { round } from '../../shared/utils/measurements.js';

/**
 * Nutrition calculation formulas (§7).
 *
 * These are recognized, documented estimators — NOT medical advice. All values
 * are approximations the user may override.
 *
 * - BMR: Mifflin-St Jeor equation (1990), the current standard for predictive
 *   resting metabolic rate.
 * - TDEE: BMR × an activity factor (Katch-style activity multipliers).
 * - Calorie target: TDEE adjusted for the fitness goal (±deficit/surplus).
 * - Macros: protein scaled to body weight, fat as a % of energy, carbs as the
 *   remainder, fiber per 1000 kcal.
 */

/** Activity multipliers applied to BMR to estimate TDEE. */
export const ACTIVITY_MULTIPLIERS: Record<ActivityLevel, number> = {
  sedentary: 1.2,
  light: 1.375,
  moderate: 1.55,
  active: 1.725,
  very_active: 1.9,
};

/** Calorie delta applied to TDEE per fitness goal (kcal/day). */
export const GOAL_CALORIE_DELTA: Record<FitnessGoal, number> = {
  lose: -500, // ~0.45 kg/week deficit
  maintain: 0,
  gain: 300, // lean surplus
};

// Safe bounds aligned with the DB CHECK constraint (500–10000).
const MIN_CALORIES = 1200;
const MAX_CALORIES = 10000;

export interface BmrInputs {
  weightKg: number;
  heightCm: number;
  age: number;
  gender: Gender;
}

/** Mifflin-St Jeor BMR (kcal/day). Non-binary uses the average of the sex constants. */
export function calculateBmr({ weightKg, heightCm, age, gender }: BmrInputs): number {
  const base = 10 * weightKg + 6.25 * heightCm - 5 * age;
  const sexOffset =
    gender === 'male' ? 5 : gender === 'female' ? -161 : -78; // (5 + -161) / 2
  return round(base + sexOffset, 0);
}

export function calculateTdee(bmr: number, activityLevel: ActivityLevel): number {
  return round(bmr * ACTIVITY_MULTIPLIERS[activityLevel], 0);
}

export function calculateCalorieTarget(tdee: number, goal: FitnessGoal): number {
  const target = tdee + GOAL_CALORIE_DELTA[goal];
  return Math.min(MAX_CALORIES, Math.max(MIN_CALORIES, Math.round(target)));
}

export interface MacroTargets {
  proteinG: number;
  carbsG: number;
  fatG: number;
  fiberG: number;
}

/**
 * Macro split:
 *  - protein: 2.0 g/kg when cutting, else 1.8 g/kg
 *  - fat: 25% of calories (9 kcal/g)
 *  - carbs: remaining energy (4 kcal/g), floored at 0
 *  - fiber: 14 g per 1000 kcal
 */
export function calculateMacros(calories: number, weightKg: number, goal: FitnessGoal): MacroTargets {
  const proteinG = round(weightKg * (goal === 'lose' ? 2.0 : 1.8), 0);
  const fatG = round((calories * 0.25) / 9, 0);
  const carbsG = Math.max(0, round((calories - proteinG * 4 - fatG * 9) / 4, 0));
  const fiberG = round((calories / 1000) * 14, 0);
  return { proteinG, carbsG, fatG, fiberG };
}

export interface NutritionTargets {
  bmr: number;
  tdee: number;
  calories: number;
  macros: MacroTargets;
}

export interface TargetInputs {
  weightKg: number;
  heightCm: number;
  age: number;
  gender: Gender;
  activityLevel: ActivityLevel;
  fitnessGoal: FitnessGoal;
}

/** Full target calculation from physical inputs. */
export function calculateTargets(input: TargetInputs): NutritionTargets {
  const bmr = calculateBmr(input);
  const tdee = calculateTdee(bmr, input.activityLevel);
  const calories = calculateCalorieTarget(tdee, input.fitnessGoal);
  const macros = calculateMacros(calories, input.weightKg, input.fitnessGoal);
  return { bmr, tdee, calories, macros };
}

/** Body Mass Index (kg/m²). */
export function calculateBmi(weightKg: number, heightCm: number): number {
  const heightM = heightCm / 100;
  return round(weightKg / (heightM * heightM), 1);
}

export function bmiCategory(bmi: number): string {
  if (bmi < 18.5) return 'underweight';
  if (bmi < 25) return 'normal';
  if (bmi < 30) return 'overweight';
  return 'obese';
}
