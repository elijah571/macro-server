import type { DiaryEntry } from '@prisma/client';
import type { MealView } from '../meals/meals.types.js';

/**
 * The diary entry shape consumed by the frontend (macro/src/services/api.ts):
 * `{ entryId, meal, addedAt }`. The embedded `meal` is the SNAPSHOT captured at
 * log time, so diary history stays accurate even if the source meal is later
 * edited or deleted (the snapshot column is the system of record for history).
 */
export interface DiaryEntryView {
  entryId: string;
  meal: MealView;
  addedAt: string;
}

export function serializeDiaryEntry(entry: DiaryEntry): DiaryEntryView {
  return {
    entryId: entry.id,
    meal: entry.mealSnapshot as unknown as MealView,
    addedAt: entry.eatenAt.toISOString(),
  };
}

export interface DiaryDaySummary {
  date: string;
  entriesCount: number;
  totals: { calories: number; protein: number; carbs: number; fat: number };
  goal: number;
  remaining: number;
}
