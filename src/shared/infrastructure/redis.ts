import { Redis } from 'ioredis';
import { env } from '../../config/env.js';
import { logger } from '../../config/logger.js';

/**
 * Redis connection management (§12, §23).
 *
 * A single lazy connection is shared for BullMQ and caching. If REDIS_URL is not
 * configured the helpers return null and callers degrade gracefully (no worker,
 * no distributed cache) rather than crashing — the API still serves HTTP.
 *
 * BullMQ requires `maxRetriesPerRequest: null` on its connection.
 */
let connection: Redis | null = null;
let attempted = false;

export function getRedis(): Redis | null {
  if (!env.REDIS_URL) return null;
  if (attempted) return connection;
  attempted = true;
  try {
    connection = new Redis(env.REDIS_URL, {
      maxRetriesPerRequest: null,
      lazyConnect: false,
    });
    connection.on('error', (err) => logger.error({ err }, 'Redis connection error'));
    connection.on('connect', () => logger.info('Redis connection established'));
  } catch (err) {
    logger.error({ err }, 'Failed to create Redis connection');
    connection = null;
  }
  return connection;
}

export async function isRedisHealthy(): Promise<boolean> {
  const redis = getRedis();
  if (!redis) return false;
  try {
    const pong = await redis.ping();
    return pong === 'PONG';
  } catch {
    return false;
  }
}

export async function disconnectRedis(): Promise<void> {
  if (connection) {
    await connection.quit().catch(() => undefined);
    connection = null;
  }
}
