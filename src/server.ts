import type { Server } from 'node:http';
import { createApp } from './app.js';
import { env } from './config/env.js';
import { logger } from './config/logger.js';
import { connectDatabase, disconnectDatabase } from './shared/infrastructure/prisma.js';
import { disconnectRedis } from './shared/infrastructure/redis.js';
import { scheduleReminderSweep, closeQueue } from './modules/notifications/notifications.queue.js';
import { startNotificationWorker, stopNotificationWorker } from './modules/notifications/notifications.worker.js';

/**
 * Process entry point. Owns the HTTP server lifecycle: verify dependencies,
 * bind the port, handle OS signals for graceful shutdown (§18, §22), and fail
 * safe on unexpected fatal errors. Later phases register additional cleanup
 * (Redis, BullMQ workers) in `shutdown`.
 */
async function start(): Promise<Server> {
  // Fail fast if a critical dependency is unreachable at boot.
  await connectDatabase();

  // Start background infrastructure (no-op if Redis is unavailable).
  startNotificationWorker();
  await scheduleReminderSweep();

  return createApp().listen(env.PORT, () => {
    logger.info(`Macro API listening on http://localhost:${env.PORT} [${env.NODE_ENV}]`);
  });
}

const server = await start().catch((err) => {
  logger.fatal({ err }, 'Failed to start server');
  process.exit(1);
});

let shuttingDown = false;

async function shutdown(signal: string): Promise<void> {
  if (shuttingDown) return;
  shuttingDown = true;
  logger.info(`${signal} received — shutting down gracefully`);

  // Stop accepting new connections, drain in-flight requests, then release
  // downstream resources (DB pool; Redis/workers added in later phases).
  server.close((err) => {
    if (err) {
      logger.error({ err }, 'Error during server close');
      process.exit(1);
    }
    logger.info('HTTP server closed');
    // Release downstream resources: worker, queue, Redis, DB.
    Promise.allSettled([
      stopNotificationWorker(),
      closeQueue(),
      disconnectRedis(),
      disconnectDatabase(),
    ])
      .catch((e) => logger.error({ err: e }, 'Error during resource cleanup'))
      .finally(() => process.exit(0));
  });

  // Hard-exit backstop if draining hangs.
  setTimeout(() => {
    logger.error('Forced shutdown after timeout');
    process.exit(1);
  }, 10_000).unref();
}

for (const signal of ['SIGTERM', 'SIGINT'] as const) {
  process.on(signal, () => void shutdown(signal));
}

process.on('unhandledRejection', (reason) => {
  logger.error({ reason }, 'Unhandled promise rejection');
});

process.on('uncaughtException', (err) => {
  logger.fatal({ err }, 'Uncaught exception — exiting');
  process.exit(1);
});
