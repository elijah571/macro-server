# Architecture

This document describes how the Macro backend is built and how its main flows
work. The diagrams use Mermaid. Each one has a short explanation under it.

## System overview

```mermaid
flowchart LR
    App["Macro mobile app (Expo)"] -->|"HTTPS /api/v1"| API["Express API"]
    API --> DB[("PostgreSQL (Prisma)")]
    API -->|"optional"| Redis[("Redis (BullMQ)")]
    Worker["Notification worker"] --> Redis
    Worker --> DB
    Worker -->|"push"| Expo["Expo Push service"]
    API -->|"SMTP, optional"| Mail["Email provider"]
    App -->|"signed direct upload"| Cloud["Cloudinary"]
    API -->|"upload signature only"| App
```

The mobile app calls one versioned REST API over HTTPS. The API uses PostgreSQL
through Prisma for all persistent data. Redis and the notification worker are
optional: when Redis is not configured, the worker does not start and reminder
scheduling is skipped, while the rest of the API keeps working. Email is sent
over SMTP when configured, otherwise messages are logged. Images are uploaded by
the app straight to Cloudinary using a short-lived signature issued by the API,
so the Cloudinary secret never leaves the server.

## One request through the layers

```mermaid
flowchart TD
    In["Incoming request"] --> RID["requestId (correlation id)"]
    RID --> Log["pino-http logging"]
    Log --> Helmet["helmet security headers"]
    Helmet --> Cors["CORS"]
    Cors --> Body["JSON body parsing (size limit)"]
    Body --> Rate["global rate limit"]
    Rate --> Router["route module"]
    Router --> Valid["validate body/query (Zod)"]
    Valid --> Auth["authenticate / authorize"]
    Auth --> Ctrl["controller"]
    Ctrl --> Svc["service (business logic)"]
    Svc --> Prisma["Prisma client"]
    Prisma --> PG[("PostgreSQL")]
    Svc --> Resp["success envelope"]
    Resp --> Out["response"]
    Valid -. invalid .-> Err["error handler"]
    Auth -. unauthorized .-> Err
    Svc -. AppError .-> Err
    Err --> Out
```

Middleware runs in a fixed order (see `src/app.ts`). Each feature lives in its own
module under `src/modules/<name>` with routes, a Zod schema, a controller, and a
service. Controllers handle HTTP; services hold the business logic and talk to
Prisma. Successful responses use one envelope `{ success, message, data, meta }`.
Errors are thrown as `AppError` and turned into `{ success: false, ... }` by the
central error handler, so no route builds error responses by hand.

## Login and token refresh

```mermaid
sequenceDiagram
    participant App
    participant API
    participant DB as PostgreSQL

    App->>API: POST /auth/login (email, password)
    API->>DB: find user, verify Argon2id hash
    API->>DB: store hashed refresh token
    API-->>App: access token (short-lived) + refresh token

    Note over App,API: later, access token has expired
    App->>API: GET /protected (Bearer access token)
    API-->>App: 401 Unauthorized
    App->>API: POST /auth/refresh (refresh token)
    API->>DB: check token hash, rotate it
    alt token valid
        API-->>App: new access token + new refresh token
        App->>API: retry original request
    else token reused or revoked
        API->>DB: revoke all sessions for the user
        API-->>App: 401 (must log in again)
    end
```

Passwords are hashed with Argon2id. The API issues a short-lived access token
(JWT) and a refresh token whose hash is stored in the database. Refresh tokens
rotate on every use. If an old refresh token is reused, the server treats it as
theft and revokes all of the user's sessions. The mobile app refreshes once on a
`401` and retries the original request; if the server rejects the refresh token,
the app logs out.

## Reminders with Redis and the worker

```mermaid
sequenceDiagram
    participant Server as API process
    participant Queue as Redis queue
    participant Worker as Notification worker
    participant DB as PostgreSQL
    participant Expo as Expo Push

    Server->>Queue: schedule repeating reminder sweep
    Queue->>Worker: sweep job is due
    Worker->>DB: read notification preferences
    Worker->>DB: create due reminders (idempotent)
    Worker->>Expo: send push to registered devices
    Note over Server,Worker: if Redis is absent, the worker<br/>does not start and scheduling is skipped
```

When Redis is configured and the worker is enabled, the API process schedules a
repeating "sweep" job on startup. The worker reads each user's reminder settings,
creates any reminders that are due, and sends push messages to that user's
registered devices through the Expo Push service. Reminder creation is
idempotent, helped by the unique index on `(user_id, type, scheduled_for)`. If
Redis is not configured, none of this starts and the rest of the API is
unaffected.

## Image upload with Cloudinary

```mermaid
sequenceDiagram
    participant App
    participant API
    participant Cloud as Cloudinary

    App->>API: POST /uploads/cloudinary/signature (Bearer token)
    API-->>App: cloudName, apiKey, timestamp, folder, signature
    App->>Cloud: upload image with the signed params
    Cloud-->>App: secure image URL
    App->>API: save meal/recipe with the returned URL
```

The app never holds the Cloudinary API secret. It asks the authenticated API for
a short-lived upload signature, uploads the image directly to Cloudinary, and
then saves the returned secure URL with the meal or recipe. If the Cloudinary
variables are not set on the server, the signature endpoint returns a
configuration error.

## Deployment

```mermaid
flowchart TD
    subgraph Local["Local, Docker Compose"]
        CApi["api container"] --> CPg[("postgres container")]
        CApi --> CRedis[("redis container")]
    end
    subgraph Render["Render (Blueprint)"]
        RApi["macro-api web service (Docker)"] --> RPg[("macro-database PostgreSQL")]
    end
    Build["GitHub Actions + EAS"] --> APK["Android APK"]
    APK --> R2[("Cloudflare R2")]
    Site["Download website (GitHub Pages)"] --> R2
```

Two documented ways to run the backend. `docker compose up --build` starts the
API with its own PostgreSQL and Redis containers and applies migrations and the
seed on boot. The `render.yaml` Blueprint provisions a Docker web service and a
managed PostgreSQL instance; Redis and the worker are off by default there. The
mobile app is built separately with EAS, and its APK and download website are
published through GitHub Actions and Cloudflare R2 (see the app repository).

## Main design decisions

- **Modular structure.** Each domain is a self-contained module (routes, schema,
  controller, service). Controllers do HTTP; services do logic and data access.
- **One response envelope.** Every success returns `{ success, message, data,
  meta }`; errors return `{ success: false, message, errors }`. The app unwraps
  `data` centrally.
- **Validated config at boot.** `src/config/env.ts` validates environment
  variables with Zod, so a bad configuration fails fast instead of causing
  runtime surprises. Secrets are not logged.
- **Adopted SQL schema kept intact.** The Prisma models map to an existing
  PostgreSQL schema (`@map`/`@@map`). Enum-like columns are `text` plus CHECK
  constraints; allowed values are also checked with Zod at the API boundary.
  Nutrition and measurement columns are `Decimal` in the database and converted
  to plain numbers at the API boundary to match the app's contract.
- **History integrity.** Diary entries keep a `mealSnapshot`, so editing or
  deleting a meal does not change what was already logged.
- **Security built in.** Argon2id password hashing, rotating refresh tokens with
  reuse detection, account lockout counters, Helmet headers, CORS allow-list,
  rate limiting, and request-size limits.
- **Optional background work.** Redis, BullMQ, and the worker are optional. The
  API degrades gracefully when they are absent.

## Known limits

- **Redis is optional.** Without it, there is no notification worker and no
  reminder scheduling. Reminders depend on Redis being configured.
- **Email needs SMTP.** With no SMTP host set, emails (verification, password
  reset) are logged, not delivered. Some hosts (for example Render's free plan)
  block outbound SMTP ports.
- **Plan entries are not constrained in the database.** A `MealPlanEntry` may
  reference a meal, a recipe, or neither; the service layer enforces the rule.
- **Analytics are computed, not stored.** Summaries are derived from the diary,
  water, and weight tables on request (with a short in-process cache), so very
  large histories cost more to aggregate.
- **Free hosting trade-offs.** On Render's free tier the web service can spin
  down when idle and the database is time-limited without backups; use paid
  plans for durable production data.
