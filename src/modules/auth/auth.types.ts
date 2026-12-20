import type { User } from '@prisma/client';
import type { Role } from '../../shared/constants/enums.js';

/**
 * The public user shape returned to clients. This exactly matches the frontend's
 * `User` interface (macro/src/services/api.ts). Sensitive fields (passwordHash,
 * lockout counters, etc.) are NEVER included.
 */
export interface SerializedUser {
  id: string;
  email: string;
  name: string;
  role: Role;
  dailyCalorieGoal: number;
  waterGoalMl: number;
}

/** The session payload the frontend expects from register/login/refresh. */
export interface Session {
  user: SerializedUser;
  accessToken: string;
  refreshToken: string;
}

export function serializeUser(user: User): SerializedUser {
  return {
    id: user.id,
    email: user.email,
    name: user.name,
    role: user.role as Role,
    dailyCalorieGoal: user.dailyCalorieGoal,
    waterGoalMl: user.waterGoalMl,
  };
}

/** Context captured per session for device management. */
export interface DeviceContext {
  userAgent?: string | undefined;
  deviceName?: string | undefined;
}
