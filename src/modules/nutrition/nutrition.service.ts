import type { User } from '@prisma/client';
import { prisma } from '../../shared/infrastructure/prisma.js';
import { AppError } from '../../shared/errors/AppError.js';
import type { ActivityLevel, FitnessGoal, Gender } from '../../shared/constants/enums.js';
import {
  calculateTargets,
  calculateBmi,
  bmiCategory,
  type NutritionTargets,
  type TargetInputs,
} from './nutrition.formulas.js';
import type { CalculateInput } from './nutrition.schemas.js';

function ageFromDob(dob: Date): number {
  const now = new Date();
  let age = now.getFullYear() - dob.getFullYear();
  const m = now.getMonth() - dob.getMonth();
  if (m < 0 || (m === 0 && now.getDate() < dob.getDate())) age -= 1;
  return age;
}

/**
 * Derives the physical inputs needed for a target calculation from a user's
 * profile. Returns the inputs or a list of the fields still missing, so callers
 * can either compute or explain what the user must fill in.
 */
function profileInputs(
  user: User,
): { ok: true; inputs: TargetInputs } | { ok: false; missing: string[] } {
  const missing: string[] = [];
  if (user.weightKg === null) missing.push('weightKg');
  if (user.heightCm === null) missing.push('heightCm');
  if (user.dateOfBirth === null) missing.push('dateOfBirth');
  if (user.gender === null) missing.push('gender');
  if (user.activityLevel === null) missing.push('activityLevel');
  if (user.fitnessGoal === null) missing.push('fitnessGoal');
  if (missing.length > 0) return { ok: false, missing };

  return {
    ok: true,
    inputs: {
      weightKg: user.weightKg!.toNumber(),
      heightCm: user.heightCm!.toNumber(),
      age: ageFromDob(user.dateOfBirth!),
      gender: user.gender as Gender,
      activityLevel: user.activityLevel as ActivityLevel,
      fitnessGoal: user.fitnessGoal as FitnessGoal,
    },
  };
}

// The signup defaults. Goals count as "untouched" only while they still hold
// these values, so auto-calculation never overwrites a user-chosen goal.
const DEFAULT_CALORIE_GOAL = 2000;

/** True only while the user has never set a calorie or macro goal of their own. */
function hasDefaultGoals(user: User): boolean {
  return (
    user.dailyCalorieGoal === DEFAULT_CALORIE_GOAL &&
    user.proteinGoalG === null &&
    user.carbsGoalG === null &&
    user.fatGoalG === null &&
    user.fiberGoalG === null
  );
}

export const nutritionService = {
  /** Stateless calculator — no persistence. */
  calculate(input: CalculateInput): NutritionTargets {
    return calculateTargets(input);
  },

  /** True when the profile has every input needed to compute targets. */
  isProfileComplete(user: User): boolean {
    return profileInputs(user).ok;
  },

  /** Computes targets from the user's profile (read-only preview). */
  async getTargetsForUser(userId: string): Promise<NutritionTargets> {
    const user = await prisma.user.findUniqueOrThrow({ where: { id: userId } });
    const result = profileInputs(user);
    if (!result.ok) {
      throw AppError.badRequest('Insufficient profile data to calculate targets', [
        { field: 'profile', message: `Missing: ${result.missing.join(', ')}`, code: 'INCOMPLETE_PROFILE' },
      ]);
    }
    return calculateTargets(result.inputs);
  },

  /**
   * Recomputes targets from the profile and PERSISTS them to the user's goal
   * columns. Used by the explicit recalc endpoint and the profile-update hook.
   */
  async recalculateAndPersist(userId: string): Promise<NutritionTargets> {
    const targets = await this.getTargetsForUser(userId);
    await prisma.user.update({
      where: { id: userId },
      data: {
        dailyCalorieGoal: targets.calories,
        proteinGoalG: targets.macros.proteinG,
        carbsGoalG: targets.macros.carbsG,
        fatGoalG: targets.macros.fatG,
        fiberGoalG: targets.macros.fiberG,
      },
    });
    return targets;
  },

  /**
   * Auto-calculate goals exactly once: only when the profile *first* becomes
   * complete (it was incomplete before this change) AND the user has never set
   * a goal of their own. After that, goals change only via the explicit
   * Recalculate action, so routine profile/weight edits never overwrite a goal
   * the user chose. Returns true if it persisted new goals. Never throws.
   */
  async autoCalcIfFirstCompletion(userId: string, opts: { wasComplete: boolean }): Promise<boolean> {
    if (opts.wasComplete) return false;
    try {
      const user = await prisma.user.findUnique({ where: { id: userId } });
      if (!user || !profileInputs(user).ok || !hasDefaultGoals(user)) return false;
      await this.recalculateAndPersist(userId);
      return true;
    } catch {
      return false;
    }
  },

  async getBmiForUser(userId: string): Promise<{ bmi: number; category: string }> {
    const user = await prisma.user.findUniqueOrThrow({ where: { id: userId } });
    if (user.weightKg === null || user.heightCm === null) {
      throw AppError.badRequest('Height and weight are required to calculate BMI');
    }
    const bmi = calculateBmi(user.weightKg.toNumber(), user.heightCm.toNumber());
    return { bmi, category: bmiCategory(bmi) };
  },
};
