import { z } from 'zod';
import { ROLES } from '../../shared/constants/enums.js';

export const listUsersQuerySchema = z.object({
  search: z.string().trim().max(200).optional(),
  status: z.enum(['active', 'suspended']).optional(),
  page: z.coerce.number().int().min(1).default(1),
  pageSize: z.coerce.number().int().min(1).max(100).default(25),
});

export const setRoleSchema = z.object({ role: z.enum(ROLES) });

export const listAuditQuerySchema = z.object({
  action: z.string().trim().max(100).optional(),
  actorId: z.string().uuid().optional(),
  page: z.coerce.number().int().min(1).default(1),
  pageSize: z.coerce.number().int().min(1).max(100).default(50),
});

export const listMealsQuerySchema = z.object({
  search: z.string().trim().max(200).optional(),
  scope: z.enum(['all', 'custom', 'global']).default('all'),
  page: z.coerce.number().int().min(1).default(1),
  pageSize: z.coerce.number().int().min(1).max(100).default(25),
});

export type ListUsersQuery = z.infer<typeof listUsersQuerySchema>;
export type ListAuditQuery = z.infer<typeof listAuditQuerySchema>;
export type AdminListMealsQuery = z.infer<typeof listMealsQuerySchema>;
