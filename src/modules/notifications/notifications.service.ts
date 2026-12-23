import type { Device, Notification, NotificationPreference, Prisma } from '@prisma/client';
import { prisma } from '../../shared/infrastructure/prisma.js';
import { AppError } from '../../shared/errors/AppError.js';
import { env } from '../../config/env.js';
import { logger } from '../../config/logger.js';
import type { RegisterDeviceInput, UpdatePreferencesInput, ListNotificationsQuery } from './notifications.schemas.js';

export interface CreateNotificationInput {
  type: string;
  title: string;
  body: string;
  scheduledFor?: Date;
  metadata?: Record<string, unknown>;
}

export interface PreferencesView {
  mealReminders: boolean;
  waterReminders: boolean;
  weightReminders: boolean;
  breakfastTime: string;
  lunchTime: string;
  dinnerTime: string;
  waterTime: string;
  weightTime: string;
}

/** Maps a NotificationPreference row to the public shape (drops userId). */
export function serializePreferences(pref: NotificationPreference): PreferencesView {
  return {
    mealReminders: pref.mealReminders,
    waterReminders: pref.waterReminders,
    weightReminders: pref.weightReminders,
    breakfastTime: pref.breakfastTime,
    lunchTime: pref.lunchTime,
    dinnerTime: pref.dinnerTime,
    waterTime: pref.waterTime,
    weightTime: pref.weightTime,
  };
}

export const notificationsService = {
  /** Registers/moves a push token to this user (tokens are globally unique). */
  async registerDevice(userId: string, input: RegisterDeviceInput): Promise<Device> {
    const existing = await prisma.device.findUnique({ where: { pushToken: input.pushToken } });
    if (existing && existing.userId !== userId) {
      throw AppError.conflict('Push token is already registered to another account');
    }
    return prisma.device.upsert({
      where: { pushToken: input.pushToken },
      create: { userId, pushToken: input.pushToken, platform: input.platform, ...(input.deviceName ? { deviceName: input.deviceName } : {}) },
      update: { platform: input.platform, ...(input.deviceName ? { deviceName: input.deviceName } : {}), lastSeenAt: new Date() },
    });
  },

  listDevices(userId: string): Promise<Device[]> {
    return prisma.device.findMany({ where: { userId }, orderBy: { lastSeenAt: 'desc' } });
  },

  async removeDevice(userId: string, id: string): Promise<void> {
    const device = await prisma.device.findUnique({ where: { id } });
    if (!device || device.userId !== userId) throw AppError.notFound('Device not found');
    await prisma.device.delete({ where: { id } });
  },

  /** Returns preferences, creating defaults on first access. */
  getPreferences(userId: string): Promise<NotificationPreference> {
    return prisma.notificationPreference.upsert({
      where: { userId },
      create: { userId },
      update: {},
    });
  },

  async updatePreferences(userId: string, input: UpdatePreferencesInput): Promise<NotificationPreference> {
    await this.getPreferences(userId); // ensure a row exists
    return prisma.notificationPreference.update({
      where: { userId },
      data: input as Prisma.NotificationPreferenceUpdateInput,
    });
  },

  async list(userId: string, query: ListNotificationsQuery): Promise<{ items: Notification[]; total: number; unread: number }> {
    const where: Prisma.NotificationWhereInput = { userId };
    if (query.unreadOnly) where.readAt = null;
    const [items, total, unread] = await prisma.$transaction([
      prisma.notification.findMany({
        where,
        orderBy: { createdAt: 'desc' },
        skip: (query.page - 1) * query.pageSize,
        take: query.pageSize,
      }),
      prisma.notification.count({ where }),
      prisma.notification.count({ where: { userId, readAt: null } }),
    ]);
    return { items, total, unread };
  },

  async markRead(userId: string, id: string): Promise<void> {
    const result = await prisma.notification.updateMany({
      where: { id, userId, readAt: null },
      data: { readAt: new Date() },
    });
    if (result.count === 0) {
      const exists = await prisma.notification.findFirst({ where: { id, userId } });
      if (!exists) throw AppError.notFound('Notification not found');
    }
  },

  async markAllRead(userId: string): Promise<number> {
    const result = await prisma.notification.updateMany({
      where: { userId, readAt: null },
      data: { readAt: new Date() },
    });
    return result.count;
  },

  /** Persists a notification (optionally idempotently via scheduledFor+type). */
  async create(userId: string, input: CreateNotificationInput): Promise<Notification> {
    return prisma.notification.create({
      data: {
        userId,
        type: input.type,
        title: input.title,
        body: input.body,
        scheduledFor: input.scheduledFor ?? null,
        sentAt: new Date(),
        metadata: (input.metadata ?? {}) as Prisma.InputJsonValue,
      },
    });
  },

  /**
   * Idempotent create keyed on (userId, type, scheduledFor): returns null if a
   * matching notification already exists (so a reminder is never sent twice for
   * the same slot even if the sweep runs repeatedly).
   */
  async createIfAbsent(userId: string, input: CreateNotificationInput & { scheduledFor: Date }): Promise<Notification | null> {
    try {
      return await prisma.notification.create({
        data: {
          userId,
          type: input.type,
          title: input.title,
          body: input.body,
          scheduledFor: input.scheduledFor,
          sentAt: new Date(),
          metadata: (input.metadata ?? {}) as Prisma.InputJsonValue,
        },
      });
    } catch (error) {
      if (error && typeof error === 'object' && 'code' in error && error.code === 'P2002') return null;
      throw error;
    }
  },

  /** Best-effort Expo push to all of a user's devices. */
  async sendPush(userId: string, title: string, body: string, data: Record<string, unknown> = {}): Promise<void> {
    const devices = await prisma.device.findMany({ where: { userId } });
    const expoTokens = devices
      .map((d) => d.pushToken)
      .filter((t) => t.startsWith('ExponentPushToken') || t.startsWith('ExpoPushToken'));
    if (expoTokens.length === 0) return;

    let lastError: unknown;
    let pendingTokens = expoTokens;
    for (let attempt = 0; attempt < 3; attempt += 1) {
      try {
        const response = await fetch(env.EXPO_PUSH_URL, {
          method: 'POST',
          headers: { 'content-type': 'application/json' },
          body: JSON.stringify(pendingTokens.map((to) => ({ to, title, body, data, sound: 'default' }))),
        });
        if (!response.ok) throw new Error(`Expo Push API returned HTTP ${response.status}`);
        const payload = await response.json() as { data?: { status?: string; details?: { error?: string } }[] };
        const tickets = payload.data ?? [];
        if (tickets.length !== pendingTokens.length) throw new Error('Expo Push API returned an incomplete ticket response');
        const invalidTokens: string[] = [];
        const retryTokens: string[] = [];
        tickets.forEach((ticket, index) => {
          const token = pendingTokens[index];
          if (!token || ticket.status !== 'error') return;
          if (ticket.details?.error === 'DeviceNotRegistered') invalidTokens.push(token);
          else retryTokens.push(token);
        });
        if (invalidTokens.length) {
          await prisma.device.deleteMany({ where: { userId, pushToken: { in: invalidTokens } } });
        }
        if (retryTokens.length === 0) return;
        pendingTokens = retryTokens;
        throw new Error('Expo Push API reported a delivery error');
        return;
      } catch (err) {
        lastError = err;
        if (attempt < 2) await new Promise((resolve) => setTimeout(resolve, 300 * (2 ** attempt)));
      }
    }
    logger.error({ err: lastError, userId }, 'Failed to send push notification after retries');
    throw lastError;
  },
};
