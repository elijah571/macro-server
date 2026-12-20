import { createHash } from 'node:crypto';
import { Router } from 'express';
import { z } from 'zod';
import { env } from '../../config/env.js';
import { AppError } from '../../shared/errors/AppError.js';
import { asyncHandler } from '../../shared/http/asyncHandler.js';
import { sendSuccess } from '../../shared/http/response.js';
import { authenticate } from '../../shared/middleware/authenticate.js';

const bodySchema = z.object({
  resource: z.enum(['meal', 'recipe']),
});

export function signCloudinaryParams(params: Record<string, string>, apiSecret: string): string {
  const canonical = Object.entries(params)
    .filter(([, value]) => value !== '')
    .sort(([a], [b]) => a.localeCompare(b))
    .map(([key, value]) => `${key}=${value}`)
    .join('&');
  return createHash('sha1').update(`${canonical}${apiSecret}`).digest('hex');
}

export const uploadsRouter = Router();
uploadsRouter.use(authenticate);
uploadsRouter.post('/cloudinary/signature', asyncHandler(async (req, res) => {
  const parsed = bodySchema.safeParse(req.body);
  if (!parsed.success) throw AppError.badRequest('Choose a valid image resource.');
  if (!env.CLOUDINARY_CLOUD_NAME || !env.CLOUDINARY_API_KEY || !env.CLOUDINARY_API_SECRET) {
    throw AppError.internal('Image uploads are not configured on this server.');
  }

  const timestamp = Math.floor(Date.now() / 1000).toString();
  const folder = `macro/${parsed.data.resource}-images`;
  const signature = signCloudinaryParams({ folder, timestamp }, env.CLOUDINARY_API_SECRET);
  sendSuccess(res, {
    cloudName: env.CLOUDINARY_CLOUD_NAME,
    apiKey: env.CLOUDINARY_API_KEY,
    timestamp,
    folder,
    signature,
  });
}));
