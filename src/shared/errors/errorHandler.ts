import type { ErrorRequestHandler, RequestHandler } from 'express';
import { ZodError } from 'zod';
import { isProduction } from '../../config/env.js';
import { AppError } from './AppError.js';
import { sendError, type ErrorDetail } from '../http/response.js';

/**
 * 404 handler — mounted after all routes. Converts an unmatched path into an
 * operational error so it flows through the single error path below.
 */
export const notFoundHandler: RequestHandler = (req, _res, next) => {
  next(AppError.notFound(`Route not found: ${req.method} ${req.originalUrl}`));
};

/**
 * Central error handler — the ONLY place that turns thrown errors into HTTP
 * responses. Guarantees the consistent error envelope and never leaks stack
 * traces, DB errors, or internal messages in production (§18, Rule 11).
 */
export const errorHandler: ErrorRequestHandler = (err, req, res, _next) => {
  let statusCode = 500;
  let message = 'Internal server error';
  let errors: ErrorDetail[] = [];

  if (err instanceof AppError) {
    statusCode = err.statusCode;
    message = err.message;
    errors = err.errors;
  } else if (err instanceof ZodError) {
    statusCode = 400;
    message = 'Validation failed';
    errors = err.issues.map((issue) => {
      const field = issue.path.join('.');
      const detail: ErrorDetail = { message: issue.message, code: issue.code };
      if (field) detail.field = field;
      return detail;
    });
  } else if (err instanceof SyntaxError && 'body' in err) {
    // Thrown by express.json() on malformed JSON payloads.
    statusCode = 400;
    message = 'Malformed JSON in request body';
  }

  // Log server-side with full context; the client only sees a safe message.
  const log = req.log ?? console;
  if (statusCode >= 500) {
    log.error({ err, statusCode }, 'Unhandled server error');
    if (isProduction) {
      message = 'Internal server error';
      errors = [];
    }
  } else {
    log.warn({ err: { message: err?.message }, statusCode }, 'Request failed');
  }

  sendError(res, statusCode, message, errors);
};
