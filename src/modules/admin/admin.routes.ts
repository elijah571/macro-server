import { Router } from 'express';
import { z } from 'zod';
import type { Request, Response } from 'express';
import { asyncHandler } from '../../shared/http/asyncHandler.js';
import { authenticate } from '../../shared/middleware/authenticate.js';
import { requireRole } from '../../shared/middleware/authorize.js';
import { validateBody } from '../../shared/middleware/validate.js';
import { sendSuccess } from '../../shared/http/response.js';
import { AppError } from '../../shared/errors/AppError.js';
import { adminService } from './admin.service.js';
import { serializeMealDetail } from '../meals/meals.types.js';
import {
  listUsersQuerySchema,
  setRoleSchema,
  listAuditQuerySchema,
  listMealsQuerySchema,
} from './admin.schemas.js';

const uuid = z.string().uuid();

function adminId(req: Request): string {
  if (!req.user) throw AppError.unauthorized();
  return req.user.id;
}

function idParam(req: Request, label: string): string {
  const r = uuid.safeParse(req.params.id);
  if (!r.success) throw AppError.notFound(`${label} not found`);
  return r.data;
}

/**
 * Admin routes (mounted at /api/v1/admin). The entire router is gated by
 * authenticate + requireRole('admin') — never reachable by ordinary users (§17).
 */
export const adminRouter = Router();
adminRouter.use(authenticate, requireRole('admin'));

// Users
adminRouter.get(
  '/users',
  asyncHandler(async (req: Request, res: Response) => {
    const q = listUsersQuerySchema.parse(req.query);
    const { users, total, page, pageSize } = await adminService.listUsers(q);
    sendSuccess(res, { items: users }, { meta: { total, page, pageSize } });
  }),
);
adminRouter.get(
  '/users/:id',
  asyncHandler(async (req: Request, res: Response) => {
    sendSuccess(res, await adminService.getUser(idParam(req, 'User')));
  }),
);
adminRouter.post(
  '/users/:id/suspend',
  asyncHandler(async (req: Request, res: Response) => {
    sendSuccess(res, await adminService.suspendUser(adminId(req), idParam(req, 'User')), { message: 'User suspended' });
  }),
);
adminRouter.post(
  '/users/:id/reactivate',
  asyncHandler(async (req: Request, res: Response) => {
    sendSuccess(res, await adminService.reactivateUser(adminId(req), idParam(req, 'User')), { message: 'User reactivated' });
  }),
);
adminRouter.patch(
  '/users/:id/role',
  validateBody(setRoleSchema),
  asyncHandler(async (req: Request, res: Response) => {
    const { role } = req.body as { role: 'user' | 'admin' };
    sendSuccess(res, await adminService.setRole(adminId(req), idParam(req, 'User'), role), { message: 'Role updated' });
  }),
);
adminRouter.delete(
  '/users/:id',
  asyncHandler(async (req: Request, res: Response) => {
    await adminService.deleteUser(adminId(req), idParam(req, 'User'));
    sendSuccess(res, null, { message: 'User deleted' });
  }),
);

// Meal moderation
adminRouter.get(
  '/meals',
  asyncHandler(async (req: Request, res: Response) => {
    const q = listMealsQuerySchema.parse(req.query);
    const { meals, total, page, pageSize } = await adminService.listMeals(q);
    sendSuccess(res, { items: meals.map(serializeMealDetail) }, { meta: { total, page, pageSize } });
  }),
);
adminRouter.delete(
  '/meals/:id',
  asyncHandler(async (req: Request, res: Response) => {
    await adminService.deleteMeal(adminId(req), idParam(req, 'Meal'));
    sendSuccess(res, null, { message: 'Meal removed' });
  }),
);

// Audit & stats
adminRouter.get(
  '/audit-logs',
  asyncHandler(async (req: Request, res: Response) => {
    const q = listAuditQuerySchema.parse(req.query);
    const { logs, total, page, pageSize } = await adminService.listAuditLogs(q);
    sendSuccess(res, { items: logs }, { meta: { total, page, pageSize } });
  }),
);
adminRouter.get(
  '/stats',
  asyncHandler(async (_req: Request, res: Response) => {
    sendSuccess(res, await adminService.stats());
  }),
);
