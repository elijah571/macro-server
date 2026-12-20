import type { Request, Response } from 'express';
import { sendSuccess, sendError } from '../../shared/http/response.js';
import { env } from '../../config/env.js';
import { isDatabaseHealthy } from '../../shared/infrastructure/prisma.js';
import { isRedisHealthy } from '../../shared/infrastructure/redis.js';

/**
 * Health & readiness endpoints (§18, §23).
 *
 * - liveness:  the process is up and can serve requests.
 * - readiness: the process AND its critical dependencies (DB, Redis) are ready.
 *   Returns 503 if any dependency is down so orchestrators stop routing traffic.
 *   Redis is added to `checks` in Phase 12.
 */
export function liveness(_req: Request, res: Response): void {
  sendSuccess(res, { status: 'ok' }, { message: 'Service is live' });
}

export async function readiness(_req: Request, res: Response): Promise<void> {
  const [dbHealthy, redisConfigured, redisHealthy] = await Promise.all([
    isDatabaseHealthy(),
    Promise.resolve(Boolean(env.REDIS_URL)),
    isRedisHealthy(),
  ]);

  // Redis is optional infrastructure: when configured it must be healthy;
  // when not configured it's reported as "disabled" and doesn't block readiness.
  const redisStatus = !redisConfigured ? 'disabled' : redisHealthy ? 'ok' : 'down';
  const checks = { database: dbHealthy ? 'ok' : 'down', redis: redisStatus } as const;
  const healthy = dbHealthy && (!redisConfigured || redisHealthy);

  const data = {
    status: healthy ? 'ok' : 'degraded',
    uptime: Math.round(process.uptime()),
    environment: env.NODE_ENV,
    checks,
  };

  if (healthy) {
    sendSuccess(res, data, { message: 'Service is ready' });
  } else {
    sendError(res, 503, 'Service is not ready', [
      { message: 'A critical dependency is unavailable', code: 'DEPENDENCY_DOWN' },
    ]);
  }
}
