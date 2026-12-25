import type { Prisma, User } from '@prisma/client';
import { prisma } from '../../shared/infrastructure/prisma.js';
import { writeAudit } from '../../shared/infrastructure/audit.js';
import { AppError } from '../../shared/errors/AppError.js';
import { verifyPassword } from '../../shared/security/password.js';
import { nutritionService } from '../nutrition/nutrition.service.js';
import { analyticsService } from '../analytics/analytics.service.js';
import type {
  UpdateProfileInput,
  UpdateSettingsInput,
} from './users.schemas.js';

// Profile fields that, when changed, affect calculated nutrition targets.
const TARGET_AFFECTING_FIELDS = [
  'weightKg',
  'heightCm',
  'dateOfBirth',
  'gender',
  'activityLevel',
  'fitnessGoal',
] as const;

async function getUserOrThrow(userId: string): Promise<User> {
  const user = await prisma.user.findUnique({ where: { id: userId } });
  if (!user || user.deactivatedAt) throw AppError.unauthorized('Account not found');
  return user;
}

export const usersService = {
  getProfile(userId: string): Promise<User> {
    return getUserOrThrow(userId);
  },

  /**
   * Partial profile update. The input is already whitelisted + validated by Zod
   * (mass-assignment safe); jsonb array fields are passed through as-is.
   *
   * NOTE: when weight/height/activity/fitness change, the nutrition engine
   * (Phase 5) will recompute calorie/macro targets. That hook is added there.
   */
  async updateProfile(userId: string, input: UpdateProfileInput): Promise<User> {
    const before = await getUserOrThrow(userId);
    const wasComplete = nutritionService.isProfileComplete(before);
    // Absent keys are `undefined`, which Prisma treats as "leave unchanged".
    const data = input as Prisma.UserUpdateInput;
    const updated = await prisma.user.update({ where: { id: userId }, data });
    if (input.timezone !== undefined || TARGET_AFFECTING_FIELDS.some((f) => input[f] !== undefined)) {
      analyticsService.invalidateDashboard(userId);
    }

    // Auto-calculate goals only the first time the profile becomes complete and
    // only while the user has never set a goal themselves (see nutritionService).
    // After that, goals change exclusively via the explicit Recalculate action.
    if (await nutritionService.autoCalcIfFirstCompletion(userId, { wasComplete })) {
      return prisma.user.findUniqueOrThrow({ where: { id: userId } });
    }
    return updated;
  },

  async getSettings(userId: string): Promise<User> {
    return getUserOrThrow(userId);
  },

  async updateSettings(userId: string, input: UpdateSettingsInput): Promise<User> {
    await getUserOrThrow(userId);
    const updated = await prisma.user.update({ where: { id: userId }, data: input as Prisma.UserUpdateInput });
    analyticsService.invalidateDashboard(userId);
    return updated;
  },

  /** Soft action: deactivates the account and revokes all sessions. Reversible by an admin (Phase 13). */
  async deactivate(userId: string, password: string): Promise<void> {
    const user = await getUserOrThrow(userId);
    if (!(await verifyPassword(user.passwordHash, password))) {
      throw AppError.badRequest('Password is incorrect');
    }
    await prisma.$transaction([
      prisma.user.update({ where: { id: userId }, data: { deactivatedAt: new Date() } }),
      prisma.refreshToken.updateMany({
        where: { userId, revokedAt: null },
        data: { revokedAt: new Date() },
      }),
    ]);
    await writeAudit({ actorId: userId, action: 'user.deactivated', targetType: 'user', targetId: userId });
  },

  /**
   * Hard delete (right to erasure). Cascades to all owned data via FK rules
   * (meals, diary, water, weight, tokens, etc.). Audit rows are retained with a
   * null actor (audit_logs.actor_id is ON DELETE SET NULL).
   */
  async deleteAccount(userId: string, password: string): Promise<void> {
    const user = await getUserOrThrow(userId);
    if (!(await verifyPassword(user.passwordHash, password))) {
      throw AppError.badRequest('Password is incorrect');
    }
    await writeAudit({
      actorId: userId,
      action: 'user.deleted',
      targetType: 'user',
      targetId: userId,
      metadata: { email: user.email },
    });
    await prisma.user.delete({ where: { id: userId } });
  },
};
