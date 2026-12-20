import type { Request, Response } from 'express';
import { sendSuccess } from '../../shared/http/response.js';
import { AppError } from '../../shared/errors/AppError.js';
import { nutritionService } from './nutrition.service.js';
import type { CalculateInput } from './nutrition.schemas.js';

function requireUserId(req: Request): string {
  if (!req.user) throw AppError.unauthorized();
  return req.user.id;
}

export const nutritionController = {
  calculate(req: Request, res: Response): void {
    const targets = nutritionService.calculate(req.body as CalculateInput);
    sendSuccess(res, { targets }, { message: 'Nutrition targets calculated (estimates only)' });
  },

  async getTargets(req: Request, res: Response): Promise<void> {
    const targets = await nutritionService.getTargetsForUser(requireUserId(req));
    sendSuccess(res, { targets });
  },

  async recalculate(req: Request, res: Response): Promise<void> {
    const targets = await nutritionService.recalculateAndPersist(requireUserId(req));
    sendSuccess(res, { targets }, { message: 'Goals updated from your profile' });
  },

  async getBmi(req: Request, res: Response): Promise<void> {
    const result = await nutritionService.getBmiForUser(requireUserId(req));
    sendSuccess(res, result);
  },
};
