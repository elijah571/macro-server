import type { DiaryEntry, Prisma } from '@prisma/client';
import { prisma } from '../../shared/infrastructure/prisma.js';
import { AppError } from '../../shared/errors/AppError.js';
import { serializeMeal, type MealView } from '../meals/meals.types.js';
import { mealsService } from '../meals/meals.service.js';
import { analyticsService } from '../analytics/analytics.service.js';
import { localDateString, localDayRangeUtc } from '../../shared/utils/datetime.js';
import type { DiaryDaySummary } from './diary.types.js';
import type { CreateDiaryEntryInput, UpdateDiaryEntryInput } from './diary.schemas.js';

// Cap the unfiltered history returned to the client (the frontend filters to
// "today" locally); full history is available via the date-ranged endpoints.
const DEFAULT_HISTORY_LIMIT = 500;

export const diaryService = {
  /** All of a user's entries, newest first (bounded). */
  list(userId: string): Promise<DiaryEntry[]> {
    return prisma.diaryEntry.findMany({
      where: { userId },
      orderBy: { eatenAt: 'desc' },
      take: DEFAULT_HISTORY_LIMIT,
    });
  },

  async history(userId: string, page: number, pageSize: number): Promise<{ items: DiaryEntry[]; total: number }> {
    const [items, total] = await prisma.$transaction([
      prisma.diaryEntry.findMany({ where: { userId }, orderBy: { eatenAt: 'desc' }, skip: (page - 1) * pageSize, take: pageSize }),
      prisma.diaryEntry.count({ where: { userId } }),
    ]);
    return { items, total };
  },

  /** Entries for a single local calendar day (user timezone). */
  async listForDate(userId: string, date?: string): Promise<{ date: string; entries: DiaryEntry[] }> {
    const tz = await this.userTimezone(userId);
    const day = date ?? localDateString(tz);
    const { start, end } = localDayRangeUtc(tz, day);
    const entries = await prisma.diaryEntry.findMany({
      where: { userId, eatenAt: { gte: start, lt: end } },
      orderBy: { eatenAt: 'asc' },
    });
    return { date: day, entries };
  },

  async create(userId: string, input: CreateDiaryEntryInput): Promise<DiaryEntry> {
    // Loads the meal with visibility check (IDOR), then snapshots it.
    const meal = await mealsService.getById(userId, input.mealId);
    const entry = await prisma.diaryEntry.create({
      data: {
        userId,
        mealId: meal.id,
        eatenAt: input.eatenAt ?? new Date(),
        mealSnapshot: serializeMeal(meal) as unknown as Prisma.InputJsonValue,
      },
    });
    analyticsService.invalidateDashboard(userId);
    return entry;
  },

  async update(userId: string, id: string, input: UpdateDiaryEntryInput): Promise<DiaryEntry> {
    const existing = await prisma.diaryEntry.findUnique({ where: { id } });
    if (!existing || existing.userId !== userId) throw AppError.notFound('Diary entry not found');

    const data: Prisma.DiaryEntryUpdateInput = {};
    if (input.eatenAt) data.eatenAt = input.eatenAt;
    if (input.mealId) {
      const meal = await mealsService.getById(userId, input.mealId);
      data.meal = { connect: { id: meal.id } };
      data.mealSnapshot = serializeMeal(meal) as unknown as Prisma.InputJsonValue;
    }
    const updated = await prisma.diaryEntry.update({ where: { id }, data });
    analyticsService.invalidateDashboard(userId);
    return updated;
  },

  async remove(userId: string, id: string): Promise<void> {
    const existing = await prisma.diaryEntry.findUnique({ where: { id } });
    if (!existing || existing.userId !== userId) throw AppError.notFound('Diary entry not found');
    await prisma.diaryEntry.delete({ where: { id } });
    analyticsService.invalidateDashboard(userId);
  },

  /** Daily nutrition summary with remaining calories against the user's goal. */
  async summary(userId: string, date?: string): Promise<DiaryDaySummary> {
    const user = await prisma.user.findUniqueOrThrow({ where: { id: userId } });
    const tz = user.timezone;
    const day = date ?? localDateString(tz);
    const { start, end } = localDayRangeUtc(tz, day);
    const entries = await prisma.diaryEntry.findMany({
      where: { userId, eatenAt: { gte: start, lt: end } },
    });

    const totals = entries.reduce(
      (acc, e) => {
        const m = e.mealSnapshot as unknown as MealView;
        acc.calories += m.calories ?? 0;
        acc.protein += m.protein ?? 0;
        acc.carbs += m.carbs ?? 0;
        acc.fat += m.fat ?? 0;
        return acc;
      },
      { calories: 0, protein: 0, carbs: 0, fat: 0 },
    );

    const round = (n: number) => Math.round(n * 10) / 10;
    return {
      date: day,
      entriesCount: entries.length,
      totals: {
        calories: Math.round(totals.calories),
        protein: round(totals.protein),
        carbs: round(totals.carbs),
        fat: round(totals.fat),
      },
      goal: user.dailyCalorieGoal,
      remaining: Math.round(user.dailyCalorieGoal - totals.calories),
    };
  },

  async userTimezone(userId: string): Promise<string> {
    const user = await prisma.user.findUniqueOrThrow({
      where: { id: userId },
      select: { timezone: true },
    });
    return user.timezone;
  },
};
