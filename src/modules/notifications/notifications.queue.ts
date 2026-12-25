import { Queue } from 'bullmq';
import { getRedis } from '../../shared/infrastructure/redis.js';
import { isTest } from '../../config/env.js';
import { logger } from '../../config/logger.js';

/**
 * BullMQ queue for notifications (§12, §15). Lazily created and null-safe: when
 * Redis is unavailable, enqueue calls no-op with a warning so request handling
 * never fails because background infra is down.
 */
export const REMINDERS_QUEUE = 'reminders';

export type ReminderJob =
  | { kind: 'sweep' }
  | { kind: 'send'; userId: string; type: string; title: string; body: string };

let queue: Queue<ReminderJob> | null = null;

export function getRemindersQueue(): Queue<ReminderJob> | null {
  // Never enqueue from the test suite: tests share the dev `.env` (same Redis,
  // same queue name) and delete their throwaway users in teardown, so a job
  // left in the queue would later fail the dev worker with a user FK violation.
  // Returning null makes enqueue callers use their synchronous fallback instead,
  // keeping test jobs entirely out of the dev Redis queue.
  if (isTest) return null;
  if (queue) return queue;
  const connection = getRedis();
  if (!connection) return null;
  queue = new Queue<ReminderJob>(REMINDERS_QUEUE, { connection });
  return queue;
}

/** Registers the repeating sweep that generates due reminders (every 5 min). */
export async function scheduleReminderSweep(): Promise<void> {
  const q = getRemindersQueue();
  if (!q) {
    logger.warn('Redis unavailable — reminder scheduling disabled');
    return;
  }
  await q.add(
    'sweep',
    { kind: 'sweep' },
    {
      repeat: { every: 5 * 60 * 1000 },
      jobId: 'reminder-sweep',
      removeOnComplete: true,
      removeOnFail: 100,
    },
  );
  logger.info('Reminder sweep scheduled (every 5m)');
}

/** Enqueues an immediate notification (used by the test endpoint). */
export async function enqueueSend(
  userId: string,
  payload: { type: string; title: string; body: string },
): Promise<boolean> {
  const q = getRemindersQueue();
  if (!q) return false;
  await q.add('send', { kind: 'send', userId, ...payload }, { removeOnComplete: true, attempts: 3 });
  return true;
}

export async function closeQueue(): Promise<void> {
  if (queue) {
    await queue.close().catch(() => undefined);
    queue = null;
  }
}
