import type { ErrorDetail } from '../http/response.js';

/**
 * Operational error with an HTTP status.
 *
 * "Operational" = an expected failure we can describe to the client (validation,
 * not-found, unauthorized, etc.), as opposed to a programmer error / unexpected
 * crash. The error handler trusts `AppError` messages and sends them through;
 * anything else is treated as internal and its details are hidden in production
 * (Rule 11, §18 — never leak stack traces or internals).
 */
export class AppError extends Error {
  readonly statusCode: number;
  readonly errors: ErrorDetail[];
  readonly isOperational: boolean;
  readonly code: string | undefined;

  constructor(
    statusCode: number,
    message: string,
    options: { errors?: ErrorDetail[]; code?: string; isOperational?: boolean } = {},
  ) {
    super(message);
    this.name = new.target.name;
    this.statusCode = statusCode;
    this.errors = options.errors ?? [];
    this.code = options.code;
    this.isOperational = options.isOperational ?? true;
    Error.captureStackTrace?.(this, new.target);
  }

  static badRequest(message = 'Bad request', errors?: ErrorDetail[]): AppError {
    return new AppError(400, message, { errors: errors ?? [], code: 'BAD_REQUEST' });
  }

  static unauthorized(message = 'Authentication required'): AppError {
    return new AppError(401, message, { code: 'UNAUTHORIZED' });
  }

  static forbidden(message = 'You do not have permission to perform this action'): AppError {
    return new AppError(403, message, { code: 'FORBIDDEN' });
  }

  static notFound(message = 'Resource not found'): AppError {
    return new AppError(404, message, { code: 'NOT_FOUND' });
  }

  static conflict(message = 'Resource conflict'): AppError {
    return new AppError(409, message, { code: 'CONFLICT' });
  }

  static tooManyRequests(message = 'Too many requests'): AppError {
    return new AppError(429, message, { code: 'TOO_MANY_REQUESTS' });
  }

  static internal(message = 'Internal server error'): AppError {
    return new AppError(500, message, { code: 'INTERNAL', isOperational: false });
  }
}
