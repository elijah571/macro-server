import { Worker } from 'bullmq';
import { getRedis } from '../../shared/infrastructure/redis.js';
import { env } from '../../config/env.js';
import { logger } from '../../config/logger.js';
import { prisma } from '../../shared/infrastructure/prisma.js';
import { localDateString } from '../../shared/utils/datetime.js';
import { REMINDERS_QUEUE, type ReminderJob } from './notifications.queue.js';
import { notificationsService } from './notifications.service.js';

/** Builds the UTC Date for a local HH:MM time today in a timezone. */
export function scheduledForDate(tz: string, dateStr: string, hhmm: string): Date {
  const [year, month, day] = dateStr.split('-').map(Number);
  const [hour, minute] = hhmm.split(':').map(Number);
  const desiredLocal = Date.UTC(year!, month! - 1, day!, hour!, minute!);
  let candidate = new Date(desiredLocal);
  const formatter = new Intl.DateTimeFormat('en-GB', {
    timeZone: tz, year: 'numeric', month: '2-digit', day: '2-digit',
    hour: '2-digit', minute: '2-digit', hourCycle: 'h23',
  });
  let closestAfterGap: { date: Date; difference: number } | null = null;
  // Offset can change on the target date. Correct iteratively using the actual
  // local wall clock at the candidate instant instead of assuming midnight's offset.
  for (let attempt = 0; attempt < 4; attempt += 1) {
    const parts = Object.fromEntries(formatter.formatToParts(candidate).map((part) => [part.type, part.value]));
    const actualLocal = Date.UTC(Number(parts.year), Number(parts.month) - 1, Number(parts.day), Number(parts.hour), Number(parts.minute));
    const correction = desiredLocal - actualLocal;
    if (correction === 0) return candidate;
    if (actualLocal > desiredLocal) {
      const difference = actualLocal - desiredLocal;
      if (!closestAfterGap || difference < closestAfterGap.difference) {
        closestAfterGap = { date: candidate, difference };
      }
    }
    candidate = new Date(candidate.getTime() + correction);
  }
  // A requested wall time in the spring DST gap does not exist. The final
  // iteration intentionally resolves it to the next valid local time.
  return closestAfterGap?.date ?? candidate;
}

/**
 * Generates due reminders. Idempotent: each (user, type, slot) notification is
 * created at most once (createIfAbsent). Matches reminder times within the
 * sweep window — because the sweep runs every 5 minutes, a time "is due" when
 * the current local HH:MM is within 5 minutes after the configured time.
 *
 * `now` is injectable so tests can pin a deterministic instant instead of
 * depending on the real wall clock.
 */
export async function reminderSweep(now: Date = new Date()): Promise<number> {
  const prefs = await prisma.notificationPreference.findMany({ include: { user: true } });
  let created = 0;

  for (const pref of prefs) {
    const tz = pref.user.timezone;

    const due: { enabled: boolean; time: string; type: string; title: string; body: string; url: string }[] = [
      { enabled: pref.mealReminders, time: pref.breakfastTime, type: 'reminder.breakfast', title: 'Breakfast time', body: 'Log your breakfast in Macro.', url: '/diary' },
      { enabled: pref.mealReminders, time: pref.lunchTime, type: 'reminder.lunch', title: 'Lunch time', body: 'Log your lunch in Macro.', url: '/diary' },
      { enabled: pref.mealReminders, time: pref.dinnerTime, type: 'reminder.dinner', title: 'Dinner time', body: 'Log your dinner in Macro.', url: '/diary' },
      { enabled: pref.waterReminders, time: pref.waterTime, type: 'reminder.water', title: 'Water break', body: 'Take a moment to log your water.', url: '/water' },
      { enabled: pref.weightReminders, time: pref.weightTime, type: 'reminder.weight', title: 'Weight check-in', body: 'Log your weight in Macro.', url: '/weight-log' },
    ];

    for (const r of due) {
      if (!r.enabled) continue;
      const candidateDates = [
        localDateString(tz, now),
        localDateString(tz, new Date(now.getTime() - 36 * 60 * 60 * 1000)),
      ];
      const scheduledFor = candidateDates
        .map((date) => scheduledForDate(tz, date, r.time))
        .find((scheduled) => now.getTime() >= scheduled.getTime() && now.getTime() - scheduled.getTime() < 5 * 60 * 1000);
      if (!scheduledFor) continue;
      const notification = await notificationsService.createIfAbsent(pref.userId, {
        type: r.type,
        title: r.title,
        body: r.body,
        scheduledFor,
      });
      if (notification) {
        created += 1;
        // Best-effort: a single user's push failure (e.g. a dead Expo token)
        // must not abort the sweep for every other user. The notification row
        // is already persisted; delivery is retried on the next sweep.
        try {
          await notificationsService.sendPush(pref.userId, r.title, r.body, { type: r.type, url: r.url });
        } catch (err) {
          logger.error({ err, userId: pref.userId, type: r.type }, 'Reminder push failed; continuing sweep');
        }
      }
    }
  }
  return created;
}

/**
 * Delivers a one-off 'send' notification job. Returns false (and does nothing)
 * when the target user no longer exists, so a job enqueued before the user was
 * deleted is skipped safely instead of violating notifications_user_id_fkey and
 * being retried forever. Exported so the behaviour is unit-testable.
 */
export async function deliverSendJob(payload: {
  userId: string;
  type: string;
  title: string;
  body: string;
}): Promise<boolean> {
  const user = await prisma.user.findUnique({
    where: { id: payload.userId },
    select: { id: true },
  });
  if (!user) {
    logger.warn({ userId: payload.userId }, 'Skipping notification job for deleted user');
    return false;
  }
  await notificationsService.create(payload.userId, {
    type: payload.type,
    title: payload.title,
    body: payload.body,
  });
  await notificationsService.sendPush(payload.userId, payload.title, payload.body, {
    type: payload.type,
  });
  return true;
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
        await deliverSendJob({ userId, type, title, body });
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
