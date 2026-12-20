# Macro API

Backend service for **Macro**, a mobile calorie and nutrition tracking app. It provides account management, food logging, nutrition targets, meal planning, and administrative APIs through a versioned REST interface.

| | |
| --- | --- |
| Runtime | Node.js 24+ · TypeScript · Express 5 |
| Database | PostgreSQL · Prisma ORM |
| Background jobs | Redis · BullMQ (optional) |
| API | REST · JSON · `/api/v1` |
| API reference | Swagger UI at `/api/v1/docs` |

## Features

- Registration, login, email verification, password reset, and session management
- User profiles, calorie and water targets, nutrition calculations, and analytics
- Searchable meals, favorites, food diary, water and weight tracking
- Recipes, meal plans, device notifications, and admin operations
- Request validation, rate limiting, structured logging, health checks, and OpenAPI documentation

## Quick start

### Docker Compose

Docker Compose starts the API, PostgreSQL, and Redis. From the repository root:

```bash
cp .env.example .env
# Set a private JWT_SECRET in .env before deploying or sharing the service.
docker compose up --build
```

The API is available at `http://localhost:4001`; interactive API docs are at `http://localhost:4001/api/v1/docs`. Compose applies database migrations and seeds the shared meal catalog during startup.

To stop the services while keeping database data:

```bash
docker compose down
```

To remove the local database and Redis data as well:

```bash
docker compose down -v
```

### Deploy on Render

The repository includes a Render Blueprint at [`render.yaml`](render.yaml). To deploy it:

1. Push this repository to a Git provider supported by Render.
2. In the Render Dashboard, create a **Blueprint** and connect the repository.
3. Review the proposed `macro-api` Docker web service and `macro-database` PostgreSQL instance, then apply the Blueprint.
4. Set `CLIENT_ORIGIN` to the exact origin(s) allowed to call the API. Use a comma-separated list for multiple origins; avoid `*` for a public production API.
5. Wait for the deployment to pass its `/health/ready` check. Render runs Prisma migrations and the shared meal seed before starting the API.
6. Copy the service's `onrender.com` URL into the mobile app's `EXPO_PUBLIC_API_URL`, with `/api/v1` appended.

The Blueprint generates `JWT_SECRET` and wires the API to PostgreSQL using Render's internal connection string. Redis and the notification worker are disabled in this configuration because Redis is optional. To enable notification jobs, provision a Render Key Value service and set `REDIS_URL` and `ENABLE_WORKER=true` on the API.

The included Blueprint uses free plans to make initial setup straightforward. Render's free web services can spin down when idle, and free Postgres expires after 30 days and has no backups. Use paid plans for an app that needs durable production data and continuous availability. Render's free plan also blocks outbound SMTP ports 25, 465, and 587; use a paid service or an email provider's supported HTTPS API if email delivery is required.

To seed an admin on Render, add `ADMIN_NAME`, `ADMIN_EMAIL`, and `ADMIN_PASSWORD` as environment variables on the API service. Then trigger a deploy so the pre-deploy seed command creates or ensures that account. Store the password as a secret and don't put it in `render.yaml`.

The seed creates eight shared catalog meals with externally hosted Unsplash image URLs. These URLs are used directly by the app; seed images are not copied to Cloudinary. The photo pages and their Unsplash License details are linked here: [oatmeal and berries](https://unsplash.com/photos/assorted-fruits-in-bowls-7YLe87dcrm8), [grilled chicken salad](https://unsplash.com/photos/lunch-salad-with-grilled-chicken-V28QZvn0enw), and [salmon and quinoa](https://unsplash.com/photos/vegetable-salad-KPDbRyFOTnE). Other seeded images are similarly direct Unsplash image URLs. The seed is idempotent and updates each seeded meal's image when rerun.

Do not add placeholder users to a production database. Users create their own accounts through registration; use the admin variables above only for the initial administrator. To enable user-picked meal and recipe images, set `CLOUDINARY_CLOUD_NAME`, `CLOUDINARY_API_KEY`, and `CLOUDINARY_API_SECRET` together on the API service. The authenticated API issues short-lived upload signatures; the mobile app uploads directly to Cloudinary, and saves the returned secure URL with the meal or recipe. The API secret stays on the backend. If the three values are absent, uploads return a configuration error.

### Local development

Requirements: Node.js 24+, npm, and a reachable PostgreSQL database. Redis is optional.

```bash
npm ci
cp .env.example .env
# Configure DATABASE_URL and JWT_SECRET in .env.
npm run migrate
npm run db:seed
npm run dev
```

The development server listens on port `4001` by default. If Redis is not configured, notification worker functionality is disabled and scheduling degrades gracefully.

## Configuration

Copy `.env.example` to `.env` and provide values for the environment. The application validates its required settings at startup.

| Variable | Required | Description |
| --- | --- | --- |
| `DATABASE_URL` | Yes | PostgreSQL connection string |
| `JWT_SECRET` | Yes | JWT signing secret; use a unique value of at least 32 characters per environment |
| `NODE_ENV` | No | `development`, `test`, or `production` |
| `PORT` | No | HTTP port; defaults to `4001` (Compose uses container port `4000`) |
| `CLIENT_ORIGIN` | No | Allowed CORS origins, comma-separated; defaults to `*` for local development |
| `LOG_LEVEL` | No | Pino log level; defaults to `info` |
| `REDIS_URL` | No | Redis connection string for notification jobs |
| `ENABLE_WORKER` | No | Enable the in-process BullMQ worker; defaults to `true` |
| `SMTP_HOST`, `SMTP_PORT`, `SMTP_SECURE` | No | SMTP server and transport settings |
| `SMTP_USER`, `SMTP_PASSWORD`, `SMTP_FROM` | No | SMTP credentials and sender address |
| `EMAIL_USER`, `EMAIL_PASS`, `EMAIL_FROM` | No | Alternate email credential names supported by the mailer |
| `APP_DEEP_LINK_URL` | No | Mobile app link base used in email links; defaults to `macro://` |
| `ADMIN_NAME`, `ADMIN_EMAIL`, `ADMIN_PASSWORD` | No | Initial admin account values for the database seed; configure all three together |
| `CLOUDINARY_CLOUD_NAME`, `CLOUDINARY_API_KEY`, `CLOUDINARY_API_SECRET` | No | Enable signed Cloudinary uploads; configure all three together |

For SMTP, use your provider's host and credentials. Port `465` usually requires `SMTP_SECURE=true`; port `587` usually uses `SMTP_SECURE=false` with STARTTLS. When no SMTP host is configured, email messages are logged for local development.

### Seed an admin account

Set `ADMIN_NAME`, `ADMIN_EMAIL`, and `ADMIN_PASSWORD` in `.env`. Use a password of at least 12 characters. Then run `npm run db:seed` (or start the Compose stack after setting those values). The seed creates the account with the `admin` role and marks its email as verified. Passwords are hashed with Argon2id. On later seed runs, the existing password and profile are preserved while the role is ensured to be `admin`.

Keep real credentials in an untracked `.env` file or a deployment secret store. Never commit them.

## API overview

All versioned routes use the `/api/v1` prefix. The root endpoint returns API metadata, and the generated OpenAPI document is available at `/api/v1/docs.json`.

| Area | Route prefix | Examples |
| --- | --- | --- |
| Authentication | `/auth` | Register, login, refresh, verify email, manage sessions |
| Profile and settings | `/users`, `/settings` | Read/update profile, update nutrition goals |
| Nutrition | `/nutrition` | Nutrition and calorie calculations |
| Meals | `/meals` | Search, create, update, favorite meals |
| Diary | `/diary` | Log meals and retrieve daily summaries |
| Water and weight | `/water`, `/weight` | Track hydration and measurements |
| Analytics | `/analytics` | Nutrition and progress summaries |
| Recipes and planning | `/recipes`, `/meal-plans` | Manage recipes and plan meals |
| Notifications | `/notifications` | Manage preferences, devices, and notifications |
| Administration | `/admin` | User and platform administration (admin role required) |

Most protected endpoints require `Authorization: Bearer <access-token>`. Request and response schemas are documented in Swagger UI.

Successful responses use a consistent envelope:

```json
{
  "success": true,
  "message": "Request completed",
  "data": {},
  "meta": {}
}
```

Errors return `success: false` with a message and, when applicable, field-level `errors`.

## Health checks

| Endpoint | Purpose |
| --- | --- |
| `GET /health` | Liveness check |
| `GET /health/live` | Liveness check |
| `GET /health/ready` | Readiness check including dependencies |

## Development commands

| Command | Purpose |
| --- | --- |
| `npm run dev` | Start the API with hot reload |
| `npm run build` | Generate Prisma Client and compile TypeScript |
| `npm start` | Start the compiled server |
| `npm run typecheck` | Run TypeScript checks |
| `npm test` | Run the Vitest test suite |
| `npm run migrate:dev` | Create/apply migrations during development |
| `npm run migrate` | Apply committed migrations |
| `npm run migrate:status` | Show migration status |
| `npm run db:seed` | Seed shared meals and optional admin account |
| `npm run prisma:studio` | Open Prisma Studio |

## Project layout

```text
src/
├── config/       Validated environment and logger configuration
├── docs/         OpenAPI document
├── modules/      Domain routes, services, schemas, and controllers
├── shared/       Middleware, security, errors, and infrastructure
├── app.ts        Express application setup
└── server.ts     Server lifecycle and graceful shutdown
prisma/
├── migrations/   Database migration history
├── schema.prisma Prisma data model
└── seed.ts       Shared meals and optional admin seed
```

The database model and entity relationships are documented in the [ERD](docs/ERD.md).

## Mobile app integration

The API is designed for the Macro React Native client. See [the integration guide](docs/REACT_NATIVE_INTEGRATION.md) for client configuration and request examples.
