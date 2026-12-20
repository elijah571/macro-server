import { Router } from 'express';
import { asyncHandler } from '../../shared/http/asyncHandler.js';
import { authenticate } from '../../shared/middleware/authenticate.js';
import { validateBody } from '../../shared/middleware/validate.js';
import { nutritionController } from './nutrition.controller.js';
import { calculateSchema } from './nutrition.schemas.js';

/** Nutrition engine routes (mounted at /api/v1/nutrition). All require auth. */
export const nutritionRouter = Router();

nutritionRouter.use(authenticate);

nutritionRouter.post('/calculate', validateBody(calculateSchema), nutritionController.calculate);
nutritionRouter.get('/targets', asyncHandler(nutritionController.getTargets));
nutritionRouter.post('/recalculate', asyncHandler(nutritionController.recalculate));
nutritionRouter.get('/bmi', asyncHandler(nutritionController.getBmi));
