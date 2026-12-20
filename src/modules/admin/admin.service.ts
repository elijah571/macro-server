import type { Prisma, User } from '@prisma/client';
import { prisma } from '../../shared/infrastructure/prisma.js';
import { writeAudit } from '../../shared/infrastructure/audit.js';
import { AppError } from '../../shared/errors/AppError.js';
import type { Role } from '../../shared/constants/enums.js';
import type { ListUsersQuery, ListAuditQuery, AdminListMealsQuery } from './admin.schemas.js';

/**
 * Administration (§17). Every method here is reachable only behind
 * requireRole('admin'); all mutating actions are audit-logged with the acting
 * admin as actor. "Suspension" reuses the deactivatedAt column (which the auth
 * layer already treats as a hard block).
 */
export interface AdminUserView {
  id: string;
  email: string;
  name: string;
  role: string;
  emailVerified: boolean;
  status: 'active' | 'suspended' | 'locked';
  createdAt: string;
  updatedAt: string;
}

function userStatus(user: User): AdminUserView['status'] {
  if (user.deactivatedAt) return 'suspended';
  if (user.lockedUntil && user.lockedUntil > new Date()) return 'locked';
  return 'active';
}

export function serializeAdminUser(user: User): AdminUserView {
  return {
    id: user.id,
    email: user.email,
    name: user.name,
    role: user.role,
    emailVerified: user.emailVerifiedAt !== null,
    status: userStatus(user),
    createdAt: user.createdAt.toISOString(),
    updatedAt: user.updatedAt.toISOString(),
  };
}

export const adminService = {
  async listUsers(query: ListUsersQuery) {
    const where: Prisma.UserWhereInput = {};
    if (query.search) {
      where.OR = [
        { email: { contains: query.search, mode: 'insensitive' } },
        { name: { contains: query.search, mode: 'insensitive' } },
      ];
    }
    if (query.status === 'suspended') where.deactivatedAt = { not: null };
    else if (query.status === 'active') where.deactivatedAt = null;

    const [users, total] = await prisma.$transaction([
      prisma.user.findMany({
        where,
        orderBy: { createdAt: 'desc' },
        skip: (query.page - 1) * query.pageSize,
        take: query.pageSize,
      }),
      prisma.user.count({ where }),
    ]);
    return { users: users.map(serializeAdminUser), total, page: query.page, pageSize: query.pageSize };
  },

  async getUser(id: string): Promise<AdminUserView> {
    const user = await prisma.user.findUnique({ where: { id } });
    if (!user) throw AppError.notFound('User not found');
    return serializeAdminUser(user);
  },

  async suspendUser(adminId: string, id: string): Promise<AdminUserView> {
    if (adminId === id) throw AppError.badRequest('You cannot suspend your own account');
    const user = await prisma.user.findUnique({ where: { id } });
    if (!user) throw AppError.notFound('User not found');

    const [updated] = await prisma.$transaction([
      prisma.user.update({ where: { id }, data: { deactivatedAt: new Date() } }),
      prisma.refreshToken.updateMany({ where: { userId: id, revokedAt: null }, data: { revokedAt: new Date() } }),
    ]);
    await writeAudit({ actorId: adminId, action: 'admin.user_suspended', targetType: 'user', targetId: id });
    return serializeAdminUser(updated);
  },

  async reactivateUser(adminId: string, id: string): Promise<AdminUserView> {
    const user = await prisma.user.findUnique({ where: { id } });
    if (!user) throw AppError.notFound('User not found');
    const updated = await prisma.user.update({
      where: { id },
      data: { deactivatedAt: null, failedLoginCount: 0, lockedUntil: null },
    });
    await writeAudit({ actorId: adminId, action: 'admin.user_reactivated', targetType: 'user', targetId: id });
    return serializeAdminUser(updated);
  },

  async setRole(adminId: string, id: string, role: Role): Promise<AdminUserView> {
    if (adminId === id) throw AppError.badRequest('You cannot change your own role');
    const user = await prisma.user.findUnique({ where: { id } });
    if (!user) throw AppError.notFound('User not found');
    const updated = await prisma.user.update({ where: { id }, data: { role } });
    await writeAudit({
      actorId: adminId,
      action: 'admin.user_role_changed',
      targetType: 'user',
      targetId: id,
      metadata: { from: user.role, to: role },
    });
    return serializeAdminUser(updated);
  },

  async deleteUser(adminId: string, id: string): Promise<void> {
    if (adminId === id) throw AppError.badRequest('You cannot delete your own account here');
    const user = await prisma.user.findUnique({ where: { id } });
    if (!user) throw AppError.notFound('User not found');
    await writeAudit({
      actorId: adminId,
      action: 'admin.user_deleted',
      targetType: 'user',
      targetId: id,
      metadata: { email: user.email },
    });
    await prisma.user.delete({ where: { id } });
  },

  async listMeals(query: AdminListMealsQuery) {
    const where: Prisma.MealWhereInput = {};
    if (query.scope === 'custom') where.ownerId = { not: null };
    else if (query.scope === 'global') where.ownerId = null;
    if (query.search) {
      where.OR = [
        { name: { contains: query.search, mode: 'insensitive' } },
        { brand: { contains: query.search, mode: 'insensitive' } },
      ];
    }
    const [meals, total] = await prisma.$transaction([
      prisma.meal.findMany({
        where,
        orderBy: { createdAt: 'desc' },
        skip: (query.page - 1) * query.pageSize,
        take: query.pageSize,
      }),
      prisma.meal.count({ where }),
    ]);
    return { meals, total, page: query.page, pageSize: query.pageSize };
  },

  /** Moderation: an admin may remove ANY meal (including user-owned). */
  async deleteMeal(adminId: string, id: string): Promise<void> {
    const meal = await prisma.meal.findUnique({ where: { id } });
    if (!meal) throw AppError.notFound('Meal not found');
    await prisma.meal.delete({ where: { id } });
    await writeAudit({ actorId: adminId, action: 'admin.meal_removed', targetType: 'meal', targetId: id });
  },

  async listAuditLogs(query: ListAuditQuery) {
    const where: Prisma.AuditLogWhereInput = {};
    if (query.action) where.action = query.action;
    if (query.actorId) where.actorId = query.actorId;
    const [logs, total] = await prisma.$transaction([
      prisma.auditLog.findMany({
        where,
        orderBy: { createdAt: 'desc' },
        skip: (query.page - 1) * query.pageSize,
        take: query.pageSize,
      }),
      prisma.auditLog.count({ where }),
    ]);
    return { logs, total, page: query.page, pageSize: query.pageSize };
  },

  async stats() {
    const now = new Date();
    const dayAgo = new Date(now.getTime() - 86400 * 1000);
    const weekAgo = new Date(now.getTime() - 7 * 86400 * 1000);
    const [totalUsers, suspended, verified, admins, customMeals, globalMeals, diaryEntries, activeToday, activeWeek] =
      await prisma.$transaction([
        prisma.user.count(),
        prisma.user.count({ where: { deactivatedAt: { not: null } } }),
        prisma.user.count({ where: { emailVerifiedAt: { not: null } } }),
        prisma.user.count({ where: { role: 'admin' } }),
        prisma.meal.count({ where: { ownerId: { not: null } } }),
        prisma.meal.count({ where: { ownerId: null } }),
        prisma.diaryEntry.count(),
        prisma.diaryEntry.findMany({ where: { createdAt: { gte: dayAgo } }, distinct: ['userId'], select: { userId: true } }),
        prisma.diaryEntry.findMany({ where: { createdAt: { gte: weekAgo } }, distinct: ['userId'], select: { userId: true } }),
      ]);
    return {
      users: { total: totalUsers, suspended, verified, admins },
      meals: { custom: customMeals, global: globalMeals },
      diary: { totalEntries: diaryEntries },
      activity: { activeUsersToday: activeToday.length, activeUsersThisWeek: activeWeek.length },
    };
  },
};
