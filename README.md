# Macro API

Backend service for **Macro**, a mobile calorie and nutrition tracking app. It
provides account management, food logging, nutrition targets, meal planning, and
administrative APIs through a versioned REST interface.

## Related repository

The mobile app that consumes this API lives in a separate repository:

- **Macro app (Expo):** https://github.com/elijah571/macro/tree/master

Design docs in this repository:

- [Architecture](docs/ARCHITECTURE.md) — system and flow diagrams.
- [Entity relationship diagram](docs/ERD.md) — database model.
- [React Native integration guide](docs/REACT_NATIVE_INTEGRATION.md) — how the app talks to the API.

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
- Signed Cloudinary upload signatures for meal and recipe images
- Request validation, rate limiting, structured logging, health checks, and OpenAPI documentation

## Tech stack

- **Language and runtime:** TypeScript on Node.js 24+.
- **Web framework:** Express 5.
- **Database:** PostgreSQL with the Prisma ORM and Prisma Migrate.
- **Validation:** Zod at the API boundary and for environment configuration.
- **Auth and security:** JSON Web Tokens, Argon2id password hashing, Helmet, CORS, and `express-rate-limit`.
- **Background jobs (optional):** Redis with BullMQ and an in-process worker.
- **Email:** Nodemailer (SMTP), or logging when SMTP is not configured.
- **Logging:** Pino with `pino-http` and request correlation ids.
- **API docs:** OpenAPI served with `swagger-ui-express`.
- **Testing:** Vitest with Supertest.

## Architecture

```mermaid
flowchart LR
    App["Macro app"] -->|"HTTPS /api/v1"| API["Express API"]
    API --> DB[("PostgreSQL")]
    API -->|"optional"| Redis[("Redis / BullMQ")]
    Worker["Notification worker"] --> Redis
    Worker --> DB
    App -->|"signed upload"| Cloud["Cloudinary"]
```

Each domain is a module under `src/modules/<name>` with routes, a Zod schema, a
controller, and a service. Controllers handle HTTP; services hold the business
logic and use Prisma. See [docs/ARCHITECTURE.md](docs/ARCHITECTURE.md) for the
full set of diagrams and design notes.

## Project layout

```text
src/
├── config/       Validated environment and logger configuration
├── docs/         OpenAPI document
├── modules/      Domain modules (routes, schemas, controllers, services)
├── shared/       Middleware, security, errors, email, and infrastructure
├── app.ts        Express application setup (middleware order, route mounting)
└── server.ts     Server lifecycle and graceful shutdown
prisma/
├── migrations/   Database migration history (SQL)
├── schema.prisma Prisma data model
└── seed.ts       Shared meals and optional admin seed
tests/            Vitest integration and unit tests
docs/             Architecture, ERD, and integration guides
```

Modules under `src/modules`: `auth`, `users`, `nutrition`, `meals`, `diary`,
`water`, `weight`, `analytics`, `recipes`, `meal-planning`, `notifications`,
`uploads`, `admin`, and `health`.

## Quick start

### Docker Compose

Docker Compose starts the API, PostgreSQL, and Redis. From the repository root:

```bash
cp .env.example .env
# Set a private JWT_SECRET in .env before deploying or sharing the service.
docker compose up --build
```

The API is available at `http://localhost:4001`; interactive API docs are at
`http://localhost:4001/api/v1/docs`. Compose applies database migrations and
seeds the shared meal catalog during startup.

To stop the services while keeping database data:

```bash
docker compose down
```

To remove the local database and Redis data as well:

```bash
docker compose down -v
```

### Local development

Requirements: Node.js 24+, npm, and a reachable PostgreSQL database. Redis is
optional.

```bash
npm ci
cp .env.example .env
# Configure DATABASE_URL and JWT_SECRET in .env.
npm run migrate
npm run db:seed
npm run dev
```

The development server listens on port `4001` by default. If Redis is not
configured, the notification worker is disabled and scheduling degrades
gracefully.

## Configuration

Copy `.env.example` to `.env` and provide values for the environment. The
application validates its settings at startup and exits with a clear message if
a required value is missing or invalid. The table lists variable names and their
purpose only; see `.env.example` for the format.

| Variable | Required | Purpose |
| --- | --- | --- |
| `DATABASE_URL` | Yes | PostgreSQL connection string |
| `JWT_SECRET` | Yes | Root signing secret (at least 32 characters); per-purpose token secrets are derived from it |
| `NODE_ENV` | No | `development`, `test`, or `production` |
| `PORT` | No | HTTP port (default `4001`; Compose uses container port `4000`) |
| `CLIENT_ORIGIN` | No | Allowed CORS origins, comma-separated (`*` for local development) |
| `LOG_LEVEL` | No | Pino log level |
| `RATE_LIMIT_WINDOW_MS` | No | Rate-limit window length in milliseconds |
| `RATE_LIMIT_MAX` | No | Maximum requests per window per client |
| `BODY_LIMIT` | No | Maximum accepted JSON body size |
| `ACCESS_TOKEN_TTL` | No | Access token lifetime |
| `REFRESH_TOKEN_DAYS` | No | Refresh token lifetime in days |
| `EMAIL_VERIFICATION_TTL` | No | Email verification token lifetime |
| `PASSWORD_RESET_TTL` | No | Password reset token lifetime |
| `MAX_FAILED_LOGINS` | No | Failed logins before an account is locked |
| `LOCKOUT_MINUTES` | No | Lockout duration after too many failed logins |
| `REDIS_URL` | No | Redis connection string for notification jobs |
| `ENABLE_WORKER` | No | Enable the in-process BullMQ worker |
| `EXPO_PUSH_URL` | No | Expo push endpoint used when devices are registered |
| `SMTP_HOST`, `SMTP_PORT`, `SMTP_SECURE` | No | SMTP server and transport settings |
| `SMTP_USER`, `SMTP_PASSWORD`, `SMTP_FROM` | No | SMTP credentials and sender address |
| `EMAIL_USER`, `EMAIL_PASS`, `EMAIL_FROM` | No | Alternate email credential names supported by the mailer |
| `APP_DEEP_LINK_URL` | No | Mobile app link base used in email links |
| `ADMIN_NAME`, `ADMIN_EMAIL`, `ADMIN_PASSWORD` | No | Initial admin account for the seed; set all three together |
| `CLOUDINARY_CLOUD_NAME`, `CLOUDINARY_API_KEY`, `CLOUDINARY_API_SECRET` | No | Enable signed Cloudinary uploads; set all three together |
| `TEST_DATABASE_URL` | No | Separate local database for the test suite (see Testing) |

The Docker Compose file also reads a few compose-only variables from `.env`
(`DATABASE_URL_DOCKER`, `REDIS_URL_DOCKER`, `POSTGRES_USER`, `POSTGRES_PASSWORD`,
`POSTGRES_DB`, `CONTAINER_PORT`) to wire the containers together. These are used
by Compose, not by the application code.

For SMTP, use your provider's host and credentials. Port `465` usually requires
`SMTP_SECURE=true`; port `587` usually uses `SMTP_SECURE=false` with STARTTLS.
When no SMTP host is configured, email messages are logged for local development.

Keep real credentials in an untracked `.env` file or a deployment secret store.
Never commit them.

## Database: migrations and seed

- **Apply committed migrations:** `npm run migrate` (runs `prisma migrate deploy`).
- **Create a migration during development:** `npm run migrate:dev`.
- **Check migration status:** `npm run migrate:status`.
- **Seed data:** `npm run db:seed`.

The seed inserts eight shared catalog meals with stable ids, so it is idempotent
and safe to run again. It also creates an optional first admin account when
`ADMIN_NAME`, `ADMIN_EMAIL`, and `ADMIN_PASSWORD` are set. Use a password of at
least 12 characters; it is hashed with Argon2id. On later runs the existing
password and profile are preserved while the role is ensured to be `admin`. Under
Docker Compose, migrations and the seed run automatically on startup.

## Testing

Tests run with Vitest and Supertest. The suite writes to a database, so point it
at a separate, disposable local database. Set `TEST_DATABASE_URL` (preferred);
if it is absent, `DATABASE_URL` is used. The test setup refuses to run against a
non-local host.

```bash
# Example: a local, disposable test database.
export TEST_DATABASE_URL="postgresql://macro:macro_dev_password@localhost:5432/macromate_test"
npm test
```

Before the suite runs, the global setup applies migrations and the meal seed to
the test database. The admin account is not created during tests.

## API overview

All versioned routes use the `/api/v1` prefix. The root endpoint returns API
metadata, and the generated OpenAPI document is available at `/api/v1/docs.json`.

| Area | Route prefix | Examples |
| --- | --- | --- |
| Authentication | `/auth` | Register, login, refresh, verify email, manage sessions |
| Profile and settings | `/users`, `/settings` | Read/update profile, update nutrition goals |
| Nutrition | `/nutrition` | Nutrition and calorie calculations, targets, BMI |
| Meals | `/meals` | Search, create, update, favorite meals |
| Diary | `/diary` | Log meals and retrieve daily summaries |
| Water and weight | `/water`, `/weight` | Track hydration and measurements |
| Analytics | `/analytics` | Dashboard and weekly/monthly summaries |
| Recipes and planning | `/recipes`, `/meal-plans` | Manage recipes and plan meals |
| Notifications | `/notifications` | Manage preferences, devices, and notifications |
| Uploads | `/uploads` | Request signed Cloudinary upload parameters |
| Administration | `/admin` | User and platform administration (admin role required) |

Most protected endpoints require `Authorization: Bearer <access-token>`. Request
and response schemas are documented in Swagger UI at `/api/v1/docs`.

Successful responses use a consistent envelope:

```json
{
  "success": true,
  "message": "Request completed",
  "data": {},
  "meta": {}
}
```

Errors return `success: false` with a message and, when applicable, field-level
`errors`.

### Health checks

| Endpoint | Purpose |
| --- | --- |
| `GET /health` | Liveness check |
| `GET /health/live` | Liveness check |
| `GET /health/ready` | Readiness check including dependencies |

## Security

- **Passwords** are hashed with Argon2id and never returned by the API.
- **Access tokens** are short-lived JWTs; **refresh tokens** are stored hashed,
  rotate on every use, and trigger a full session revoke if an old token is
  reused.
- **Account lockout** blocks logins after too many failures for a set time.
- **Input validation** with Zod runs on request bodies and queries; enum-like
  values are also enforced by database CHECK constraints.
- **Transport and headers** are protected with Helmet and a CORS allow-list.
- **Abuse limits:** a global rate limit and a request-body size limit apply to
  all requests.
- **Ownership checks** scope user data to its owner; admin routes require the
  `admin` role.
- **Secrets** are validated at boot and never logged. The Cloudinary secret
  stays on the server; the app only receives a short-lived upload signature.

## Deployment

### Docker Compose

`docker compose up --build` runs the API with its own PostgreSQL and Redis
containers and applies migrations and the seed on boot. See Quick start above.

### Render

The repository includes a Render Blueprint at [`render.yaml`](render.yaml). To
deploy it:

1. Push this repository to a Git provider supported by Render.
2. In the Render Dashboard, create a **Blueprint** and connect the repository.
3. Review the proposed `macro-api` Docker web service and `macro-database`
   PostgreSQL instance, then apply the Blueprint.
4. Set `CLIENT_ORIGIN` to the exact origin(s) allowed to call the API. Use a
   comma-separated list for multiple origins; avoid `*` for a public production
   API.
5. Wait for the deployment to pass its `/health/ready` check. Render runs Prisma
   migrations and the shared meal seed before starting the API.
6. Copy the service's `onrender.com` URL into the mobile app's
   `EXPO_PUBLIC_API_URL`, with `/api/v1` appended.

The Blueprint generates `JWT_SECRET` and wires the API to PostgreSQL using
Render's internal connection string. Redis and the notification worker are off in
this configuration because Redis is optional. To enable notification jobs,
provision a Redis/Key Value service and set `REDIS_URL` and `ENABLE_WORKER=true`
on the API.

The included Blueprint uses free plans for easy first setup. Free web services
can spin down when idle, and free PostgreSQL is time-limited and has no backups.
Use paid plans for durable production data and continuous availability. Render's
free plan also blocks outbound SMTP ports 25, 465, and 587; use a paid service or
an email provider's supported HTTPS API if email delivery is required.

To seed an admin on Render, add `ADMIN_NAME`, `ADMIN_EMAIL`, and `ADMIN_PASSWORD`
as environment variables on the API service, then trigger a deploy so the seed
ensures that account. Store the password as a secret; do not put it in
`render.yaml`.

To enable user-picked meal and recipe images, set `CLOUDINARY_CLOUD_NAME`,
`CLOUDINARY_API_KEY`, and `CLOUDINARY_API_SECRET` together. The API issues
short-lived upload signatures; the app uploads directly to Cloudinary and saves
the returned secure URL. The API secret stays on the backend. If the three values
are absent, uploads return a configuration error.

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

## Author

Elijah Peter

The database model and entity relationships are documented in the
[ERD](docs/ERD.md); the system design is documented in
[Architecture](docs/ARCHITECTURE.md).
