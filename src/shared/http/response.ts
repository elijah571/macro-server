import type { Response } from 'express';

/**
 * Standardized API response envelope (master prompt §18).
 *
 * Every successful response is produced here so the shape is consistent across
 * the whole API. Controllers call `sendSuccess`; they never build the envelope
 * by hand. Errors are produced centrally by the error handler (`errorHandler.ts`).
 */
export interface SuccessEnvelope<T> {
  success: true;
  message: string;
  data: T;
  meta?: Record<string, unknown>;
}

export interface ErrorEnvelope {
  success: false;
  message: string;
  errors: ErrorDetail[];
}

export interface ErrorDetail {
  field?: string;
  message: string;
  code?: string;
}

export interface SendOptions {
  status?: number;
  message?: string;
  meta?: Record<string, unknown>;
}

export function sendSuccess<T>(res: Response, data: T, options: SendOptions = {}): Response {
  const { status = 200, message = 'Operation completed successfully', meta } = options;
  const body: SuccessEnvelope<T> = { success: true, message, data };
  if (meta !== undefined) body.meta = meta;
  return res.status(status).json(body);
}

export function sendError(
  res: Response,
  status: number,
  message: string,
  errors: ErrorDetail[] = [],
): Response {
  const body: ErrorEnvelope = { success: false, message, errors };
  return res.status(status).json(body);
}
