import { Router } from 'express';
import { asyncHandler } from '../../shared/http/asyncHandler.js';
import { validateBody } from '../../shared/middleware/validate.js';
import { authenticate } from '../../shared/middleware/authenticate.js';
import { authRateLimiter } from '../../shared/middleware/authRateLimit.js';
import { authController } from './auth.controller.js';
import {
  registerSchema,
  loginSchema,
  refreshSchema,
  logoutSchema,
  verifyEmailSchema,
  resendVerificationSchema,
  forgotPasswordSchema,
  resetPasswordSchema,
  changePasswordSchema,
} from './auth.schemas.js';

/**
 * Auth routes, mounted at /api/v1/auth. The stricter `authRateLimiter` guards
 * the whole module. Public endpoints validate their body; protected endpoints
 * additionally require a valid access token via `authenticate`.
 */
export const authRouter = Router();

authRouter.use(authRateLimiter);

// --- Public ---
authRouter.post('/register', validateBody(registerSchema), asyncHandler(authController.register));
authRouter.post('/login', validateBody(loginSchema), asyncHandler(authController.login));
authRouter.post('/refresh', validateBody(refreshSchema), asyncHandler(authController.refresh));
authRouter.post('/logout', validateBody(logoutSchema), asyncHandler(authController.logout));
authRouter.post('/verify-email', validateBody(verifyEmailSchema), asyncHandler(authController.verifyEmail));
authRouter.post(
  '/resend-verification',
  validateBody(resendVerificationSchema),
  asyncHandler(authController.resendVerification),
);
authRouter.post(
  '/forgot-password',
  validateBody(forgotPasswordSchema),
  asyncHandler(authController.forgotPassword),
);
authRouter.post(
  '/reset-password',
  validateBody(resetPasswordSchema),
  asyncHandler(authController.resetPassword),
);

// --- Protected ---
authRouter.get('/me', authenticate, asyncHandler(authController.me));
authRouter.get('/sessions', authenticate, asyncHandler(authController.sessions));
authRouter.post('/logout-all', authenticate, asyncHandler(authController.logoutAll));
authRouter.post(
  '/change-password',
  authenticate,
  validateBody(changePasswordSchema),
  asyncHandler(authController.changePassword),
);
