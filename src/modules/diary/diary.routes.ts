import { Router } from 'express';
import { asyncHandler } from '../../shared/http/asyncHandler.js';
import { authenticate } from '../../shared/middleware/authenticate.js';
import { validateBody } from '../../shared/middleware/validate.js';
import { diaryController } from './diary.controller.js';
import { createDiaryEntrySchema, updateDiaryEntrySchema } from './diary.schemas.js';

/** Daily food diary routes (mounted at /api/v1/diary). All require auth. */
export const diaryRouter = Router();

diaryRouter.use(authenticate);

diaryRouter.get('/', asyncHandler(diaryController.list));
diaryRouter.get('/history', asyncHandler(diaryController.history));
diaryRouter.get('/day', asyncHandler(diaryController.listForDate));
diaryRouter.get('/summary', asyncHandler(diaryController.summary));
diaryRouter.post('/', validateBody(createDiaryEntrySchema), asyncHandler(diaryController.create));
diaryRouter.put('/:id', validateBody(updateDiaryEntrySchema), asyncHandler(diaryController.update));
diaryRouter.delete('/:id', asyncHandler(diaryController.remove));
