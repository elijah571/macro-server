import { Router } from 'express';
import { z } from 'zod';
import type { Request, Response } from 'express';
import { asyncHandler } from '../../shared/http/asyncHandler.js';
import { authenticate } from '../../shared/middleware/authenticate.js';
import { validateBody } from '../../shared/middleware/validate.js';
import { sendSuccess } from '../../shared/http/response.js';
import { AppError } from '../../shared/errors/AppError.js';
import { notificationsService, serializePreferences } from './notifications.service.js';
import { enqueueSend } from './notifications.queue.js';
import {
  registerDeviceSchema,
  updatePreferencesSchema,
  listNotificationsQuerySchema,
  type RegisterDeviceInput,
  type UpdatePreferencesInput,
} from './notifications.schemas.js';

const uuid = z.string().uuid();

function requireUserId(req: Request): string {
  if (!req.user) throw AppError.unauthorized();
  return req.user.id;
}
function idParam(req: Request, label: string): string {
  const r = uuid.safeParse(req.params.id);
  if (!r.success) throw AppError.notFound(`${label} not found`);
  return r.data;
}

/** Notification routes (mounted at /api/v1/notifications). */
export const notificationsRouter = Router();
notificationsRouter.use(authenticate);

// Devices
notificationsRouter.post(
  '/devices',
  validateBody(registerDeviceSchema),
  asyncHandler(async (req: Request, res: Response) => {
    const device = await notificationsService.registerDevice(requireUserId(req), req.body as RegisterDeviceInput);
    sendSuccess(res, { id: device.id, platform: device.platform }, { status: 201, message: 'Device registered' });
  }),
);
notificationsRouter.get(
  '/devices',
  asyncHandler(async (req: Request, res: Response) => {
    const devices = await notificationsService.listDevices(requireUserId(req));
    sendSuccess(res, { items: devices.map((d) => ({ id: d.id, platform: d.platform, lastSeenAt: d.lastSeenAt })) });
  }),
);
notificationsRouter.delete(
  '/devices/:id',
  asyncHandler(async (req: Request, res: Response) => {
    await notificationsService.removeDevice(requireUserId(req), idParam(req, 'Device'));
    sendSuccess(res, null, { message: 'Device removed' });
  }),
);

// Preferences
notificationsRouter.get(
  '/preferences',
  asyncHandler(async (req: Request, res: Response) => {
    const prefs = await notificationsService.getPreferences(requireUserId(req));
    sendSuccess(res, serializePreferences(prefs));
  }),
);
notificationsRouter.patch(
  '/preferences',
  validateBody(updatePreferencesSchema),
  asyncHandler(async (req: Request, res: Response) => {
    const prefs = await notificationsService.updatePreferences(requireUserId(req), req.body as UpdatePreferencesInput);
    sendSuccess(res, serializePreferences(prefs), { message: 'Preferences updated' });
  }),
);

// History
notificationsRouter.get(
  '/',
  asyncHandler(async (req: Request, res: Response) => {
    const q = listNotificationsQuerySchema.parse(req.query);
    const { items, total, unread } = await notificationsService.list(requireUserId(req), q);
    sendSuccess(res, { items, unread }, { meta: { total, page: q.page, pageSize: q.pageSize } });
  }),
);
notificationsRouter.post(
  '/:id/read',
  asyncHandler(async (req: Request, res: Response) => {
    await notificationsService.markRead(requireUserId(req), idParam(req, 'Notification'));
    sendSuccess(res, null, { message: 'Marked as read' });
  }),
);
notificationsRouter.post(
  '/read-all',
  asyncHandler(async (req: Request, res: Response) => {
    const count = await notificationsService.markAllRead(requireUserId(req));
    sendSuccess(res, { marked: count }, { message: 'All marked as read' });
  }),
);

// Test — enqueue a notification (demonstrates the BullMQ pipeline).
notificationsRouter.post(
  '/test',
  asyncHandler(async (req: Request, res: Response) => {
    const userId = requireUserId(req);
    const queued = await enqueueSend(userId, {
      type: 'test',
      title: 'Test notification',
      body: 'Your Macro notifications are working.',
    });
    if (!queued) {
      // Redis down — fall back to a synchronous persist so the feature still works.
      await notificationsService.create(userId, {
        type: 'test',
        title: 'Test notification',
        body: 'Your Macro notifications are working (queued delivery unavailable).',
      });
      await notificationsService.sendPush(userId, 'Test notification', 'Your Macro notifications are working.');
    }
    sendSuccess(res, { queued }, { message: 'Test notification dispatched' });
  }),
);
