import type { User } from '@prisma/client';
import type { Role } from '../../shared/constants/enums.js';
import { describeHeight, describeWeight, type HeightView, type WeightView } from '../../shared/utils/measurements.js';

/** Converts a Prisma Decimal (or null) to a plain number (or null). */
function decToNum(value: { toNumber(): number } | null): number | null {
  return value === null ? null : value.toNumber();
}

/** Safely reads a jsonb column that holds an array of strings. */
function asStringArray(value: unknown): string[] {
  return Array.isArray(value) ? value.filter((v): v is string => typeof v === 'string') : [];
}

function ageFromDob(dob: Date | null): number | null {
  if (!dob) return null;
  const now = new Date();
  let age = now.getFullYear() - dob.getFullYear();
  const monthDiff = now.getMonth() - dob.getMonth();
  if (monthDiff < 0 || (monthDiff === 0 && now.getDate() < dob.getDate())) age -= 1;
  return age;
}

// Fields that count toward "profile completion".
const COMPLETION_FIELDS = [
  'dateOfBirth',
  'gender',
  'heightCm',
  'weightKg',
  'activityLevel',
  'fitnessGoal',
] as const;

export interface ProfileCompletion {
  percent: number;
  complete: boolean;
  missing: string[];
}

function computeCompletion(user: User): ProfileCompletion {
  const missing = COMPLETION_FIELDS.filter((f) => user[f] === null);
  const filled = COMPLETION_FIELDS.length - missing.length;
  const percent = Math.round((filled / COMPLETION_FIELDS.length) * 100);
  return { percent, complete: missing.length === 0, missing };
}

export interface ProfileView {
  id: string;
  email: string;
  emailVerified: boolean;
  name: string;
  role: Role;
  dailyCalorieGoal: number;
  waterGoalMl: number;
  macroGoals: {
    proteinG: number | null;
    carbsG: number | null;
    fatG: number | null;
    fiberG: number | null;
  };
  dateOfBirth: string | null;
  age: number | null;
  gender: string | null;
  measurements: {
    unitSystem: string;
    height: HeightView | null;
    weight: WeightView | null;
  };
  activityLevel: string | null;
  fitnessGoal: string | null;
  dietaryPreferences: string[];
  foodAllergies: string[];
  timezone: string;
  preferredLanguage: string;
  completion: ProfileCompletion;
  createdAt: string;
  updatedAt: string;
}

export function serializeProfile(user: User): ProfileView {
  const heightCm = decToNum(user.heightCm);
  const weightKg = decToNum(user.weightKg);
  return {
    id: user.id,
    email: user.email,
    emailVerified: user.emailVerifiedAt !== null,
    name: user.name,
    role: user.role as Role,
    dailyCalorieGoal: user.dailyCalorieGoal,
    waterGoalMl: user.waterGoalMl,
    macroGoals: {
      proteinG: decToNum(user.proteinGoalG),
      carbsG: decToNum(user.carbsGoalG),
      fatG: decToNum(user.fatGoalG),
      fiberG: decToNum(user.fiberGoalG),
    },
    dateOfBirth: user.dateOfBirth ? user.dateOfBirth.toISOString().slice(0, 10) : null,
    age: ageFromDob(user.dateOfBirth),
    gender: user.gender,
    measurements: {
      unitSystem: user.unitSystem,
      height: heightCm === null ? null : describeHeight(heightCm),
      weight: weightKg === null ? null : describeWeight(weightKg),
    },
    activityLevel: user.activityLevel,
    fitnessGoal: user.fitnessGoal,
    dietaryPreferences: asStringArray(user.dietaryPreferences),
    foodAllergies: asStringArray(user.foodAllergies),
    timezone: user.timezone,
    preferredLanguage: user.preferredLanguage,
    completion: computeCompletion(user),
    createdAt: user.createdAt.toISOString(),
    updatedAt: user.updatedAt.toISOString(),
  };
}

export interface SettingsView {
  dailyCalorieGoal: number;
  waterGoalMl: number;
}

export function serializeSettings(user: User): SettingsView {
  return { dailyCalorieGoal: user.dailyCalorieGoal, waterGoalMl: user.waterGoalMl };
}
