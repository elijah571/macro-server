import type { User } from '@prisma/client';
import { prisma } from '../../shared/infrastructure/prisma.js';
import { localDateString, localDayRangeUtc } from '../../shared/utils/datetime.js';
import { round } from '../../shared/utils/measurements.js';
import { TtlCache } from '../../shared/utils/cache.js';
import type { MealView } from '../meals/meals.types.js';

/**
 * Dashboard & analytics (§16). Aggregates existing diary/water/weight data into
 * summaries and trends. Dashboard reads are cached briefly per user to absorb
 * repeated polling without hammering the DB.
 */
const dashboardCache = new TtlCache<DashboardView>(30_000);

export interface DashboardView {
  date: string;
  calories: { consumed: number; goal: number; remaining: number; percent: number };
  macros: { protein: number; carbs: number; fat: number };
  water: { amountMl: number; goalMl: number; percent: number };
  weight: { latest: number | null };
  mealsLogged: number;
}

interface DaySummary {
  date: string;
  calories: number;
  protein: number;
  carbs: number;
  fat: number;
}

export interface RangeStats {
  days: number;
  perDay: DaySummary[];
  averageCalories: number;
  totalCalories: number;
  daysOnTarget: number;
  goalAchievementPercent: number;
}

function macrosOf(snapshot: unknown): { calories: number; protein: number; carbs: number; fat: number } {
  const m = snapshot as MealView;
  return { calories: m.calories ?? 0, protein: m.protein ?? 0, carbs: m.carbs ?? 0, fat: m.fat ?? 0 };
}

export const analyticsService = {
  async dashboard(userId: string): Promise<DashboardView> {
    const cached = dashboardCache.get(userId);
    if (cached) return cached;

    const user = await prisma.user.findUniqueOrThrow({ where: { id: userId } });
    const tz = user.timezone;
    const today = localDateString(tz);
    const { start, end } = localDayRangeUtc(tz, today);

    const [entries, water, latestWeight] = await Promise.all([
      prisma.diaryEntry.findMany({ where: { userId, eatenAt: { gte: start, lt: end } } }),
      prisma.waterLog.findUnique({
        where: { userId_logDate: { userId, logDate: new Date(`${today}T00:00:00Z`) } },
      }),
      prisma.weightLog.findFirst({ where: { userId }, orderBy: { measuredAt: 'desc' } }),
    ]);

    const totals = entries.reduce(
      (acc, e) => {
        const m = macrosOf(e.mealSnapshot);
        acc.calories += m.calories;
        acc.protein += m.protein;
        acc.carbs += m.carbs;
        acc.fat += m.fat;
        return acc;
      },
      { calories: 0, protein: 0, carbs: 0, fat: 0 },
    );

    const consumed = Math.round(totals.calories);
    const amountMl = water?.amountMl ?? 0;
    const view: DashboardView = {
      date: today,
      calories: {
        consumed,
        goal: user.dailyCalorieGoal,
        remaining: user.dailyCalorieGoal - consumed,
        percent: round((consumed / user.dailyCalorieGoal) * 100, 0),
      },
      macros: { protein: round(totals.protein, 1), carbs: round(totals.carbs, 1), fat: round(totals.fat, 1) },
      water: {
        amountMl,
        goalMl: user.waterGoalMl,
        percent: round((amountMl / user.waterGoalMl) * 100, 0),
      },
      weight: { latest: latestWeight ? latestWeight.weightKg.toNumber() : null },
      mealsLogged: entries.length,
    };

    dashboardCache.set(userId, view);
    return view;
  },

  invalidateDashboard(userId: string): void {
    dashboardCache.invalidate(userId);
  },

  async range(userId: string, days: number): Promise<RangeStats> {
    const user = await prisma.user.findUniqueOrThrow({ where: { id: userId } });
    const tz = user.timezone;
    const today = localDateString(tz);
    const startDay = localDateString(tz, new Date(Date.now() - (days - 1) * 86400 * 1000));
    const { start } = localDayRangeUtc(tz, startDay);
    const { end } = localDayRangeUtc(tz, today);

    const entries = await prisma.diaryEntry.findMany({
      where: { userId, eatenAt: { gte: start, lt: end } },
    });

    // Bucket by local calendar day.
    const buckets = new Map<string, DaySummary>();
    for (let i = 0; i < days; i += 1) {
      const d = localDateString(tz, new Date(Date.now() - i * 86400 * 1000));
      buckets.set(d, { date: d, calories: 0, protein: 0, carbs: 0, fat: 0 });
    }
    for (const e of entries) {
      const d = localDateString(tz, e.eatenAt);
      const bucket = buckets.get(d);
      if (!bucket) continue;
      const m = macrosOf(e.mealSnapshot);
      bucket.calories += m.calories;
      bucket.protein += m.protein;
      bucket.carbs += m.carbs;
      bucket.fat += m.fat;
    }

    const perDay = [...buckets.values()]
      .map((b) => ({
        date: b.date,
        calories: Math.round(b.calories),
        protein: round(b.protein, 1),
        carbs: round(b.carbs, 1),
        fat: round(b.fat, 1),
      }))
      .sort((a, b) => a.date.localeCompare(b.date));

    const totalCalories = perDay.reduce((s, d) => s + d.calories, 0);
    const loggedDays = perDay.filter((d) => d.calories > 0).length;
    // "On target" = within 10% of the calorie goal.
    const tolerance = user.dailyCalorieGoal * 0.1;
    const daysOnTarget = perDay.filter(
      (d) => d.calories > 0 && Math.abs(d.calories - user.dailyCalorieGoal) <= tolerance,
    ).length;

    return {
      days,
      perDay,
      averageCalories: loggedDays ? Math.round(totalCalories / loggedDays) : 0,
      totalCalories,
      daysOnTarget,
      goalAchievementPercent: loggedDays ? round((daysOnTarget / loggedDays) * 100, 0) : 0,
    };
  },

  async trends(userId: string): Promise<{
    weight: { latest: number | null; earliest: number | null; change: number | null; count: number };
    calories: { average30d: number };
  }> {
    const weights = await prisma.weightLog.findMany({
      where: { userId },
      orderBy: { measuredAt: 'desc' },
      take: 60,
    });
    const range = await this.range(userId, 30);
    const values = weights.map((w) => w.weightKg.toNumber());
    return {
      weight: {
        latest: values[0] ?? null,
        earliest: values[values.length - 1] ?? null,
        change: values.length >= 2 ? round(values[0]! - values[values.length - 1]!, 1) : null,
        count: weights.length,
      },
      calories: { average30d: range.averageCalories },
    };
  },
};

export type { User };
