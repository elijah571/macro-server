import type { Request, Response } from 'express';
import { sendSuccess } from '../../shared/http/response.js';
import { AppError } from '../../shared/errors/AppError.js';
import { usersService } from './users.service.js';
import { serializeProfile, serializeSettings } from './users.types.js';
import type {
  UpdateProfileInput,
  UpdateSettingsInput,
  ConfirmPasswordInput,
} from './users.schemas.js';

function requireUserId(req: Request): string {
  if (!req.user) throw AppError.unauthorized();
  return req.user.id;
}

export const usersController = {
  async getProfile(req: Request, res: Response): Promise<void> {
    const user = await usersService.getProfile(requireUserId(req));
    sendSuccess(res, { profile: serializeProfile(user) });
  },

  async updateProfile(req: Request, res: Response): Promise<void> {
    const user = await usersService.updateProfile(requireUserId(req), req.body as UpdateProfileInput);
    sendSuccess(res, { profile: serializeProfile(user) }, { message: 'Profile updated' });
  },

  async getSettings(req: Request, res: Response): Promise<void> {
    const user = await usersService.getSettings(requireUserId(req));
    sendSuccess(res, serializeSettings(user));
  },

  async updateSettings(req: Request, res: Response): Promise<void> {
    const user = await usersService.updateSettings(requireUserId(req), req.body as UpdateSettingsInput);
    sendSuccess(res, serializeSettings(user), { message: 'Settings updated' });
  },

  async deactivate(req: Request, res: Response): Promise<void> {
    const { password } = req.body as ConfirmPasswordInput;
    await usersService.deactivate(requireUserId(req), password);
    sendSuccess(res, null, { message: 'Account deactivated' });
  },

  async deleteAccount(req: Request, res: Response): Promise<void> {
    const { password } = req.body as ConfirmPasswordInput;
    await usersService.deleteAccount(requireUserId(req), password);
    sendSuccess(res, null, { message: 'Account deleted' });
  },
};
