import type { Request, Response } from 'express';
import { z } from 'zod';
import { sendSuccess } from '../../shared/http/response.js';
import { AppError } from '../../shared/errors/AppError.js';
import { diaryService } from './diary.service.js';
import { serializeDiaryEntry } from './diary.types.js';
import { diaryDateQuerySchema, type CreateDiaryEntryInput, type UpdateDiaryEntryInput } from './diary.schemas.js';

const uuid = z.string().uuid();

function requireUserId(req: Request): string {
  if (!req.user) throw AppError.unauthorized();
  return req.user.id;
}

function idParam(req: Request): string {
  const result = uuid.safeParse(req.params.id);
  if (!result.success) throw AppError.notFound('Diary entry not found');
  return result.data;
}

export const diaryController = {
  // GET /diary → DiaryEntry[] (array, matching the frontend contract).
  async list(req: Request, res: Response): Promise<void> {
    const entries = await diaryService.list(requireUserId(req));
    sendSuccess(res, entries.map(serializeDiaryEntry));
  },

  async listForDate(req: Request, res: Response): Promise<void> {
    const { date } = diaryDateQuerySchema.parse(req.query);
    const { date: day, entries } = await diaryService.listForDate(requireUserId(req), date);
    sendSuccess(res, { date: day, entries: entries.map(serializeDiaryEntry) });
  },

  async summary(req: Request, res: Response): Promise<void> {
    const { date } = diaryDateQuerySchema.parse(req.query);
    const summary = await diaryService.summary(requireUserId(req), date);
    sendSuccess(res, summary);
  },

  async create(req: Request, res: Response): Promise<void> {
    const entry = await diaryService.create(requireUserId(req), req.body as CreateDiaryEntryInput);
    sendSuccess(res, serializeDiaryEntry(entry), { status: 201, message: 'Added to diary' });
  },

  async update(req: Request, res: Response): Promise<void> {
    const entry = await diaryService.update(requireUserId(req), idParam(req), req.body as UpdateDiaryEntryInput);
    sendSuccess(res, serializeDiaryEntry(entry), { message: 'Diary entry updated' });
  },

  async remove(req: Request, res: Response): Promise<void> {
    await diaryService.remove(requireUserId(req), idParam(req));
    sendSuccess(res, null, { message: 'Diary entry removed' });
  },
};
