import type { WeightLog } from '@prisma/client';
import { prisma } from '../../shared/infrastructure/prisma.js';
import { AppError } from '../../shared/errors/AppError.js';
import { calculateBmi, bmiCategory } from '../nutrition/nutrition.formulas.js';
import { round } from '../../shared/utils/measurements.js';
import { analyticsService } from '../analytics/analytics.service.js';
import { nutritionService } from '../nutrition/nutrition.service.js';

/**
 * Weight & body tracking (§11). Weights are stored in kg (canonical); clients
 * convert to/from pounds via the measurements util.
 */
export interface WeightEntryView {
  id: string;
  weightKg: number;
  measuredAt: string;
  note: string | null;
}

export interface WeightStats {
  latest: number | null;
  earliest: number | null;
  change: number | null;
  min: number | null;
  max: number | null;
  average7d: number | null;
  average30d: number | null;
  bmi: number | null;
  bmiCategory: string | null;
  count: number;
}

export interface CreateWeightInput {
  weightKg: number;
  measuredAt?: Date;
  note?: string;
}

function serialize(entry: WeightLog): WeightEntryView {
  return {
    id: entry.id,
    weightKg: entry.weightKg.toNumber(),
    measuredAt: entry.measuredAt.toISOString(),
    note: entry.note,
  };
}

function averageSince(entries: WeightLog[], sinceMs: number): number | null {
  const recent = entries.filter((e) => e.measuredAt.getTime() >= sinceMs);
  if (recent.length === 0) return null;
  const sum = recent.reduce((acc, e) => acc + e.weightKg.toNumber(), 0);
  return round(sum / recent.length, 1);
}

export const weightService = {
  async create(userId: string, input: CreateWeightInput): Promise<WeightEntryView> {
    // Logging a weight sets the profile weight, which can be the field that
    // first completes the profile. Capture completeness BEFORE that write.
    const before = await prisma.user.findUnique({ where: { id: userId } });
    const wasComplete = before ? nutritionService.isProfileComplete(before) : true;
    const entry = await prisma.$transaction(async (tx) => {
      // Lock the owning user row so concurrent create/delete operations for
      // this account serialize while selecting the current latest measurement.
      await tx.$queryRaw`SELECT id FROM users WHERE id = ${userId}::uuid FOR UPDATE`;
      const created = await tx.weightLog.create({
        data: { userId, weightKg: input.weightKg, measuredAt: input.measuredAt ?? new Date(), note: input.note ?? null },
      });
      const latest = await tx.weightLog.findFirst({ where: { userId }, orderBy: [{ measuredAt: 'desc' }, { id: 'desc' }] });
      await tx.user.update({ where: { id: userId }, data: { weightKg: latest?.weightKg ?? null } });
      return created;
    });
    // Only auto-calculate goals if this weight first completed the profile and
    // the user hasn't set a goal of their own; never overwrite a chosen goal.
    await nutritionService.autoCalcIfFirstCompletion(userId, { wasComplete });
    analyticsService.invalidateDashboard(userId);
    return serialize(entry);
  },

  async list(userId: string, limit = 180): Promise<WeightEntryView[]> {
    const rows = await prisma.weightLog.findMany({
      where: { userId },
      orderBy: { measuredAt: 'desc' },
      take: limit,
    });
    return rows.map(serialize);
  },

  async remove(userId: string, id: string): Promise<void> {
    await prisma.$transaction(async (tx) => {
      await tx.$queryRaw`SELECT id FROM users WHERE id = ${userId}::uuid FOR UPDATE`;
      const entry = await tx.weightLog.findUnique({ where: { id } });
      if (!entry || entry.userId !== userId) throw AppError.notFound('Weight entry not found');
      await tx.weightLog.delete({ where: { id } });
      const latest = await tx.weightLog.findFirst({ where: { userId }, orderBy: [{ measuredAt: 'desc' }, { id: 'desc' }] });
      // No remaining log is the established fallback: clear the profile value.
      await tx.user.update({ where: { id: userId }, data: { weightKg: latest?.weightKg ?? null } });
    });
    // Deleting a weight can only make the profile less complete, never first-
    // complete it, so goals are left untouched (only Recalculate changes them).
    analyticsService.invalidateDashboard(userId);
  },

  async stats(userId: string): Promise<WeightStats> {
    const [entries, user] = await Promise.all([
      prisma.weightLog.findMany({ where: { userId }, orderBy: { measuredAt: 'desc' } }),
      prisma.user.findUniqueOrThrow({ where: { id: userId }, select: { heightCm: true } }),
    ]);

    if (entries.length === 0) {
      return {
        latest: null, earliest: null, change: null, min: null, max: null,
        average7d: null, average30d: null, bmi: null, bmiCategory: null, count: 0,
      };
    }

    const values = entries.map((e) => e.weightKg.toNumber());
    const latest = values[0]!;
    const earliest = values[values.length - 1]!;
    const now = Date.now();

    let bmi: number | null = null;
    let category: string | null = null;
    if (user.heightCm) {
      bmi = calculateBmi(latest, user.heightCm.toNumber());
      category = bmiCategory(bmi);
    }

    return {
      latest,
      earliest,
      change: round(latest - earliest, 1),
      min: round(Math.min(...values), 1),
      max: round(Math.max(...values), 1),
      average7d: averageSince(entries, now - 7 * 86400 * 1000),
      average30d: averageSince(entries, now - 30 * 86400 * 1000),
      bmi,
      bmiCategory: category,
      count: entries.length,
    };
  },
};
