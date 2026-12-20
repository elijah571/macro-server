import { Router } from 'express';
import { asyncHandler } from '../../shared/http/asyncHandler.js';
import { authenticate } from '../../shared/middleware/authenticate.js';
import { validateBody } from '../../shared/middleware/validate.js';
import { usersController } from './users.controller.js';
import {
  updateProfileSchema,
  updateSettingsSchema,
  confirmPasswordSchema,
} from './users.schemas.js';

/**
 * User/profile routes (mounted at /api/v1/users). Every route is protected and
 * scoped to the authenticated user (`req.user.id`) — a user can only read or
 * mutate their own record, which is the baseline defense against IDOR (§19).
 */
export const usersRouter = Router();

usersRouter.use(authenticate);

usersRouter.get('/me', asyncHandler(usersController.getProfile));
usersRouter.patch('/me', validateBody(updateProfileSchema), asyncHandler(usersController.updateProfile));
usersRouter.post(
  '/me/deactivate',
  validateBody(confirmPasswordSchema),
  asyncHandler(usersController.deactivate),
);
usersRouter.delete('/me', validateBody(confirmPasswordSchema), asyncHandler(usersController.deleteAccount));

/**
 * Settings routes (mounted at /api/v1/settings) — the calorie/water goals the
 * frontend consumes. Protected and self-scoped like the profile routes.
 */
export const settingsRouter = Router();

settingsRouter.use(authenticate);
settingsRouter.get('/', asyncHandler(usersController.getSettings));
settingsRouter.patch('/', validateBody(updateSettingsSchema), asyncHandler(usersController.updateSettings));
