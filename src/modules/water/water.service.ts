import { prisma } from '../../shared/infrastructure/prisma.js';
import { analyticsService } from '../analytics/analytics.service.js';
import { localDateString } from '../../shared/utils/datetime.js';

/**
 * Hydration tracking (§12). One row per user per local calendar day
 * (water_logs has UNIQUE(user_id, log_date)), so there are no duplicates. The
 * "day" is resolved in the user's timezone.
 */
export interface WaterView {
  amountMl: number;
  date: string;
}

async function userTimezone(userId: string): Promise<string> {
  const user = await prisma.user.findUniqueOrThrow({
    where: { id: userId },
    select: { timezone: true },
  });
  return user.timezone;
}

/** Converts a YYYY-MM-DD string to a UTC-midnight Date for the DATE column. */
function toDateColumn(dateStr: string): Date {
  return new Date(`${dateStr}T00:00:00Z`);
}

export const waterService = {
  async getToday(userId: string): Promise<WaterView> {
    const date = localDateString(await userTimezone(userId));
    const row = await prisma.waterLog.findUnique({
      where: { userId_logDate: { userId, logDate: toDateColumn(date) } },
    });
    return { amountMl: row?.amountMl ?? 0, date };
  },

  /** Sets today's total to an absolute value (idempotent upsert). */
  async setToday(userId: string, amountMl: number): Promise<WaterView> {
    const date = localDateString(await userTimezone(userId));
    const logDate = toDateColumn(date);
    await prisma.waterLog.upsert({
      where: { userId_logDate: { userId, logDate } },
      create: { userId, logDate, amountMl },
      update: { amountMl, updatedAt: new Date() },
    });
    analyticsService.invalidateDashboard(userId);
    return { amountMl, date };
  },

  /** Atomically adds to today's total (safe under concurrency). */
  async addToday(userId: string, deltaMl: number): Promise<WaterView> {
    const date = localDateString(await userTimezone(userId));
    const logDate = toDateColumn(date);
    const row = await prisma.waterLog.upsert({
      where: { userId_logDate: { userId, logDate } },
      create: { userId, logDate, amountMl: Math.max(0, deltaMl) },
      update: { amountMl: { increment: deltaMl }, updatedAt: new Date() },
    });
    analyticsService.invalidateDashboard(userId);
    return { amountMl: Math.max(0, row.amountMl), date };
  },

  async history(userId: string, days = 30): Promise<WaterView[]> {
    const rows = await prisma.waterLog.findMany({
      where: { userId },
      orderBy: { logDate: 'desc' },
      take: days,
    });
    return rows.map((r) => ({
      amountMl: r.amountMl,
      date: r.logDate.toISOString().slice(0, 10),
    }));
  },
};
