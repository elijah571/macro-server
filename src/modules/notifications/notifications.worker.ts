import { Worker } from 'bullmq';
import { getRedis } from '../../shared/infrastructure/redis.js';
import { env } from '../../config/env.js';
import { logger } from '../../config/logger.js';
import { prisma } from '../../shared/infrastructure/prisma.js';
import { localDateString } from '../../shared/utils/datetime.js';
import { REMINDERS_QUEUE, type ReminderJob } from './notifications.queue.js';
import { notificationsService } from './notifications.service.js';

/** Builds the UTC Date for a local HH:MM time today in a timezone. */
function scheduledForToday(tz: string, hhmm: string): Date {
  const dateStr = localDateString(tz);
  // Reuse the day-start logic by constructing from the local date + time.
  const asUtc = new Date(`${dateStr}T${hhmm}:00Z`);
  const localeInTz = new Date(asUtc.toLocaleString('en-US', { timeZone: tz }));
  const localeInUtc = new Date(asUtc.toLocaleString('en-US', { timeZone: 'UTC' }));
  return new Date(asUtc.getTime() + (localeInUtc.getTime() - localeInTz.getTime()));
}

function localHhmm(tz: string): string {
  return new Intl.DateTimeFormat('en-GB', {
    timeZone: tz,
    hour: '2-digit',
    minute: '2-digit',
    hour12: false,
  }).format(new Date());
}

/**
 * Generates due reminders. Idempotent: each (user, type, slot) notification is
 * created at most once (createIfAbsent). Matches reminder times within the
 * sweep window — because the sweep runs every 5 minutes, a time "is due" when
 * the current local HH:MM is within 5 minutes after the configured time.
 */
export async function reminderSweep(): Promise<number> {
  const prefs = await prisma.notificationPreference.findMany({ include: { user: true } });
  let created = 0;

  for (const pref of prefs) {
    const tz = pref.user.timezone;
    const nowMinutes = toMinutes(localHhmm(tz));

    const due: { enabled: boolean; time: string; type: string; title: string; body: string }[] = [
      { enabled: pref.mealReminders, time: pref.breakfastTime, type: 'reminder.breakfast', title: 'Breakfast time', body: 'Log your breakfast in Macro.' },
      { enabled: pref.mealReminders, time: pref.lunchTime, type: 'reminder.lunch', title: 'Lunch time', body: 'Log your lunch in Macro.' },
      { enabled: pref.mealReminders, time: pref.dinnerTime, type: 'reminder.dinner', title: 'Dinner time', body: 'Log your dinner in Macro.' },
    ];

    for (const r of due) {
      if (!r.enabled) continue;
      const diff = nowMinutes - toMinutes(r.time);
      if (diff < 0 || diff >= 5) continue; // only within the 5-minute window after the slot
      const scheduledFor = scheduledForToday(tz, r.time);
      const notification = await notificationsService.createIfAbsent(pref.userId, {
        type: r.type,
        title: r.title,
        body: r.body,
        scheduledFor,
      });
      if (notification) {
        created += 1;
        await notificationsService.sendPush(pref.userId, r.title, r.body, { type: r.type });
      }
    }
  }
  return created;
}

function toMinutes(hhmm: string): number {
  const [h, m] = hhmm.split(':').map(Number);
  return (h ?? 0) * 60 + (m ?? 0);
}

let worker: Worker<ReminderJob> | null = null;

/** Starts the in-process notification worker (server.ts only). */
export function startNotificationWorker(): Worker<ReminderJob> | null {
  if (!env.ENABLE_WORKER) {
    logger.info('Notification worker disabled (ENABLE_WORKER=false)');
    return null;
  }
  const connection = getRedis();
  if (!connection) {
    logger.warn('Redis unavailable — notification worker not started');
    return null;
  }

  worker = new Worker<ReminderJob>(
    REMINDERS_QUEUE,
    async (job) => {
      if (job.data.kind === 'sweep') {
        const count = await reminderSweep();
        if (count > 0) logger.info({ count }, 'Reminder sweep created notifications');
        return;
      }
      if (job.data.kind === 'send') {
        const { userId, type, title, body } = job.data;
        await notificationsService.create(userId, { type, title, body });
        await notificationsService.sendPush(userId, title, body, { type });
      }
    },
    { connection },
  );

  worker.on('failed', (job, err) => logger.error({ err, jobId: job?.id }, 'Notification job failed'));
  logger.info('Notification worker started');
  return worker;
}

export async function stopNotificationWorker(): Promise<void> {
  if (worker) {
    await worker.close().catch(() => undefined);
    worker = null;
  }
}
