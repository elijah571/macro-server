import { z } from 'zod';

const time = z.string().regex(/^([01]\d|2[0-3]):[0-5]\d$/, 'Time must be HH:MM (24h)');

export const registerDeviceSchema = z.object({
  pushToken: z.string().trim().min(1).max(256),
  platform: z.enum(['expo', 'ios', 'android']).default('expo'),
  deviceName: z.string().trim().max(120).optional(),
});

export const updatePreferencesSchema = z
  .object({
    mealReminders: z.boolean(),
    waterReminders: z.boolean(),
    weightReminders: z.boolean(),
    breakfastTime: time,
    lunchTime: time,
    dinnerTime: time,
    waterTime: time,
    weightTime: time,
  })
  .partial()
  .refine((v) => Object.keys(v).length > 0, 'At least one preference must be provided');

export const listNotificationsQuerySchema = z.object({
  unreadOnly: z
    .enum(['true', 'false'])
    .optional()
    .transform((v) => v === 'true'),
  page: z.coerce.number().int().min(1).default(1),
  pageSize: z.coerce.number().int().min(1).max(100).default(50),
});

export type RegisterDeviceInput = z.infer<typeof registerDeviceSchema>;
export type UpdatePreferencesInput = z.infer<typeof updatePreferencesSchema>;
export type ListNotificationsQuery = z.infer<typeof listNotificationsQuerySchema>;
