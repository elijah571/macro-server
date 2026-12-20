import 'dotenv/config';
import { z } from 'zod';

/**
 * Centralized, validated environment configuration.
 *
 * Every environment variable the app reads passes through this schema, so a
 * misconfigured deployment fails loudly at boot instead of producing
 * `undefined`-driven bugs deep inside a request. Secrets are validated here but
 * never logged (see `logger.ts` redaction).
 *
 * NOTE: database / redis / auth secrets are optional in Phase 1 and become
 * required in the phases that introduce them (Phase 2 DB, Phase 3 auth).
 */
const envSchema = z.object({
  NODE_ENV: z
    .enum(['development', 'test', 'production'])
    .default('development'),

  // Local dev default is 4001 to match the frontend's EXPO_PUBLIC_API_URL.
  // In Docker, compose maps host 4001 -> container 4000 and overrides PORT.
  PORT: z.coerce.number().int().positive().default(4001),

  LOG_LEVEL: z
    .enum(['fatal', 'error', 'warn', 'info', 'debug', 'trace', 'silent'])
    .default('info'),

  // Comma-separated list of allowed origins, or "*" for any (dev only).
  CLIENT_ORIGIN: z.string().default('*'),

  // Global rate limit (requests per window per IP).
  RATE_LIMIT_WINDOW_MS: z.coerce.number().int().positive().default(60_000),
  RATE_LIMIT_MAX: z.coerce.number().int().positive().default(300),

  // Max JSON body size accepted by the API.
  BODY_LIMIT: z.string().default('1mb'),

  // Phase 2 — required.
  DATABASE_URL: z.string().url(),

  // Phase 3 — auth. JWT_SECRET is the root secret; purpose-specific secrets
  // (email verification, password reset) are derived from it via HMAC.
  JWT_SECRET: z.string().min(32),
  ACCESS_TOKEN_TTL: z.string().default('15m'),
  REFRESH_TOKEN_DAYS: z.coerce.number().int().positive().default(30),
  EMAIL_VERIFICATION_TTL: z.string().default('24h'),
  PASSWORD_RESET_TTL: z.string().default('1h'),

  // Brute-force protection / account lockout.
  MAX_FAILED_LOGINS: z.coerce.number().int().positive().default(5),
  LOCKOUT_MINUTES: z.coerce.number().int().positive().default(15),

  // Email (SMTP). When SMTP_HOST is empty, emails are logged instead of sent
  // (local dev) — see shared/email/mailer.ts.
  SMTP_HOST: z.string().default(''),
  SMTP_PORT: z.coerce.number().int().positive().default(587),
  SMTP_SECURE: z
    .enum(['true', 'false'])
    .default('false')
    .transform((v) => v === 'true'),
  SMTP_USER: z.string().default(''),
  SMTP_PASSWORD: z.string().default(''),
  SMTP_FROM: z.string().default('Macro <no-reply@macro.app>'),
  // Alternate EMAIL_* names (also accepted); resolved in the mailer.
  EMAIL_USER: z.string().default(''),
  EMAIL_PASS: z.string().default(''),
  EMAIL_FROM: z.string().default(''),
  APP_DEEP_LINK_URL: z.string().default('macro://'),

  // Phase 12 — Redis / BullMQ. Optional: when absent, the notification worker
  // is disabled and reminder scheduling degrades gracefully.
  REDIS_URL: z.string().url().optional(),
  // Enable the in-process BullMQ worker (disable to run workers separately).
  ENABLE_WORKER: z
    .enum(['true', 'false'])
    .default('true')
    .transform((v) => v === 'true'),
  // Expo push endpoint (used by the notification sender when devices exist).
  EXPO_PUSH_URL: z.string().url().default('https://exp.host/--/api/v2/push/send'),

  CLOUDINARY_CLOUD_NAME: z.string().default(''),
  CLOUDINARY_API_KEY: z.string().default(''),
  CLOUDINARY_API_SECRET: z.string().default(''),
});

const parsed = envSchema.safeParse(process.env);

if (!parsed.success) {
  // Flatten to field-level messages; never print the raw values (may be secrets).
  const issues = parsed.error.issues
    .map((i) => `  - ${i.path.join('.') || '(root)'}: ${i.message}`)
    .join('\n');
  // eslint-disable-next-line no-console
  console.error(`Invalid environment configuration:\n${issues}`);
  process.exit(1);
}

export const env = parsed.data;

export type Env = typeof env;

export const isProduction = env.NODE_ENV === 'production';
export const isTest = env.NODE_ENV === 'test';

const cloudinaryValues = [env.CLOUDINARY_CLOUD_NAME, env.CLOUDINARY_API_KEY, env.CLOUDINARY_API_SECRET];
if (cloudinaryValues.some(Boolean) && cloudinaryValues.some((value) => !value)) {
  console.error('Invalid environment configuration: set all CLOUDINARY_* values together.');
  process.exit(1);
}
