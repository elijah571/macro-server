import express, { type Express, Router } from 'express';
import cors from 'cors';
import helmet from 'helmet';
import swaggerUi from 'swagger-ui-express';
import { pinoHttp } from 'pino-http';
import { openApiDocument } from './docs/openapi.js';
import { env } from './config/env.js';
import { logger } from './config/logger.js';
import { requestId } from './shared/middleware/requestId.js';
import { globalRateLimiter } from './shared/middleware/rateLimit.js';
import { errorHandler, notFoundHandler } from './shared/errors/errorHandler.js';
import { sendSuccess } from './shared/http/response.js';
import { healthRouter } from './modules/health/health.routes.js';
import { authRouter } from './modules/auth/auth.routes.js';
import { usersRouter, settingsRouter } from './modules/users/users.routes.js';
import { nutritionRouter } from './modules/nutrition/nutrition.routes.js';
import { mealsRouter } from './modules/meals/meals.routes.js';
import { diaryRouter } from './modules/diary/diary.routes.js';
import { waterRouter } from './modules/water/water.routes.js';
import { weightRouter } from './modules/weight/weight.routes.js';
import { analyticsRouter } from './modules/analytics/analytics.routes.js';
import { adminRouter } from './modules/admin/admin.routes.js';
import { recipesRouter } from './modules/recipes/recipes.routes.js';
import { mealPlanningRouter } from './modules/meal-planning/meal-planning.routes.js';
import { notificationsRouter } from './modules/notifications/notifications.routes.js';
import { uploadsRouter } from './modules/uploads/uploads.routes.js';

/**
 * Builds the Express application WITHOUT binding a port. Keeping this pure makes
 * it trivially testable with Supertest (see tests/integration) and keeps all
 * process lifecycle concerns in server.ts.
 *
 * Middleware order matters:
 *   requestId -> logging -> security -> cors -> body parsing -> rate limit ->
 *   routes -> 404 -> error handler (must be last).
 */
export function createApp(): Express {
  const app = express();

  // Trust the first proxy hop (nginx / load balancer) so client IPs and
  // rate-limiting work correctly behind a reverse proxy.
  app.set('trust proxy', 1);
  app.disable('x-powered-by');

  // Correlation id first so every downstream log line carries it.
  app.use(requestId);
  app.use(
    pinoHttp({
      logger,
      genReqId: (req) => req.id,
      // Quieten successful health probes; keep errors verbose.
      autoLogging: {
        ignore: (req) => req.url?.startsWith('/health') ?? false,
      },
    }),
  );

  // Security headers (§19).
  app.use(helmet());

  // Strict CORS: "*" allows any origin in dev; a comma-separated list in prod.
  const allowedOrigins = env.CLIENT_ORIGIN.split(',').map((o) => o.trim());
  app.use(
    cors({
      origin: allowedOrigins.includes('*') ? true : allowedOrigins,
      credentials: true,
    }),
  );

  // Body parsing with a size cap (§19 — request-size restrictions).
  app.use(express.json({ limit: env.BODY_LIMIT }));
  app.use(express.urlencoded({ extended: true, limit: env.BODY_LIMIT }));

  // Global rate limiter (§19).
  app.use(globalRateLimiter);

  // Unversioned infrastructure routes.
  app.use(healthRouter);

  // Versioned API. Feature modules mount onto this router in later phases.
  const apiV1 = Router();
  apiV1.get('/', (_req, res) => {
    sendSuccess(res, { name: 'macro-api', version: 'v1', docs: '/api/v1/docs' }, { message: 'Macro API v1' });
  });

  // API documentation (§24). Swagger UI needs relaxed CSP for its inline assets.
  apiV1.get('/docs.json', (_req, res) => {
    res.json(openApiDocument);
  });
  apiV1.use(
    '/docs',
    helmet({ contentSecurityPolicy: false }),
    swaggerUi.serve,
    swaggerUi.setup(openApiDocument, { customSiteTitle: 'Macro API Docs' }),
  );
  apiV1.use('/auth', authRouter);
  apiV1.use('/users', usersRouter);
  apiV1.use('/settings', settingsRouter);
  apiV1.use('/nutrition', nutritionRouter);
  apiV1.use('/meals', mealsRouter);
  apiV1.use('/diary', diaryRouter);
  apiV1.use('/water', waterRouter);
  apiV1.use('/weight', weightRouter);
  apiV1.use('/analytics', analyticsRouter);
  apiV1.use('/admin', adminRouter);
  apiV1.use('/recipes', recipesRouter);
  apiV1.use('/meal-plans', mealPlanningRouter);
  apiV1.use('/notifications', notificationsRouter);
  apiV1.use('/uploads', uploadsRouter);
  app.use('/api/v1', apiV1);

  // 404 + centralized error handling (must be registered last).
  app.use(notFoundHandler);
  app.use(errorHandler);

  return app;
}
