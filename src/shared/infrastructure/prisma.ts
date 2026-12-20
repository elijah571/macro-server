import { PrismaClient } from '@prisma/client';
import { isProduction, isTest } from '../../config/env.js';
import { logger } from '../../config/logger.js';

/**
 * Prisma client singleton.
 *
 * A single pooled client is shared across the process (Prisma manages the
 * connection pool internally). In development we cache it on `globalThis` so
 * `tsx watch` hot-reloads don't leak new clients/connections on every change.
 *
 * Query/error events are piped into the Pino logger; slow queries are surfaced
 * at `warn` so they show up in the slow-query monitoring added in §23.
 */
const SLOW_QUERY_MS = 300;

const createPrismaClient = (): PrismaClient => {
  const client = new PrismaClient({
    log: [
      { level: 'query', emit: 'event' },
      { level: 'warn', emit: 'event' },
      { level: 'error', emit: 'event' },
    ],
  });

  client.$on('query', (e) => {
    if (e.duration >= SLOW_QUERY_MS) {
      logger.warn({ durationMs: e.duration, query: e.query }, 'Slow database query');
    } else if (!isProduction && !isTest) {
      logger.debug({ durationMs: e.duration }, 'db query');
    }
  });
  client.$on('warn', (e) => logger.warn({ target: e.target }, e.message));
  client.$on('error', (e) => logger.error({ target: e.target }, e.message));

  return client;
};

const globalForPrisma = globalThis as unknown as { prisma?: PrismaClient };

export const prisma = globalForPrisma.prisma ?? createPrismaClient();

if (!isProduction) globalForPrisma.prisma = prisma;

/** Verifies connectivity at boot; throws if the database is unreachable. */
export async function connectDatabase(): Promise<void> {
  await prisma.$queryRaw`SELECT 1`;
  logger.info('Database connection established');
}

/** Closes the connection pool during graceful shutdown. */
export async function disconnectDatabase(): Promise<void> {
  await prisma.$disconnect();
  logger.info('Database connection closed');
}

/** Lightweight liveness probe for the readiness health check. */
export async function isDatabaseHealthy(): Promise<boolean> {
  try {
    await prisma.$queryRaw`SELECT 1`;
    return true;
  } catch (err) {
    logger.error({ err }, 'Database health check failed');
    return false;
  }
}
