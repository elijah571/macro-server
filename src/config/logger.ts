import { pino } from 'pino';
import { env, isProduction, isTest } from './env.js';

/**
 * Structured logger (Pino).
 *
 * - Pretty-printed in development for readability; raw JSON in production so
 *   log aggregators can parse it.
 * - Silent during tests to keep output clean.
 * - Redacts anything that could leak credentials or tokens (Rule 11).
 */
export const logger = pino({
  level: isTest ? 'silent' : env.LOG_LEVEL,
  redact: {
    paths: [
      'req.headers.authorization',
      'req.headers.cookie',
      'req.body.password',
      'req.body.refreshToken',
      'res.headers["set-cookie"]',
      '*.password',
      '*.accessToken',
      '*.refreshToken',
    ],
    censor: '[REDACTED]',
  },
  ...(isProduction
    ? {}
    : {
        transport: {
          target: 'pino-pretty',
          options: { colorize: true, translateTime: 'SYS:HH:MM:ss', ignore: 'pid,hostname' },
        },
      }),
});

export type Logger = typeof logger;
