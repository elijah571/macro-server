# Macro Backend (`macro-server`)

Production-grade REST API for **Macro**, a React Native calorie-tracking app.

- **Runtime:** Node.js 24 · **Framework:** Express 5 · **Language:** TypeScript (strict)
- **Database:** PostgreSQL + Prisma *(Phase 2)* · **Cache/Jobs:** Redis + BullMQ *(Phase 12)*
- **Architecture:** modular monolith with clear domain boundaries
- **API base path:** `/api/v1`

The authoritative API contract is the frontend's RTK Query client at
`../macro/src/services/api.ts`. The backend returns a standardized envelope
(`{ success, message, data, meta }`); the frontend unwraps `.data`.

## Prerequisites

Node 24+, npm 11+, and (from Phase 2) Docker for Postgres/Redis.

## Getting started

```bash
cd macro-server
cp .env.example .env     # edit local values; .env files are never committed
npm install
npm run dev              # starts on http://localhost:4001
```

Verify:

```bash
curl http://localhost:4001/health
curl http://localhost:4001/api/v1
```

## Scripts

| Script | Purpose |
| --- | --- |
| `npm run dev` | Start with hot reload (tsx watch) |
| `npm run build` | Compile TypeScript to `dist/` |
| `npm start` | Run the compiled server |
| `npm run typecheck` | Type-check without emitting |
| `npm test` | Run the Vitest suite |

## Project structure

```
src/
├── config/        Validated env + logger
├── shared/        Cross-cutting infrastructure
│   ├── http/      Response envelope, asyncHandler
│   ├── errors/    AppError + central error handler
│   ├── middleware/ requestId, rate limiting
│   └── types/     Express type augmentation
├── modules/       Feature modules (health, then auth, meals, diary, ...)
├── app.ts         Express app factory (no port binding — testable)
└── server.ts      Process lifecycle: listen + graceful shutdown
```

## Response format

```jsonc
// success
{ "success": true, "message": "...", "data": { }, "meta": { } }
// error
{ "success": false, "message": "...", "errors": [ { "field": "...", "message": "..." } ] }
```

## Implementation phases

Built contract-first: Phase 1 foundation → DB → auth → the domains the app
consumes (meals, diary, settings, water) → remaining modules. See the master
engineering plan for the full roadmap.

**Status:** ✅ All phases complete (1–15). 15 modules, 73 passing tests, Dockerized, connected to the RN app.

### Running the full stack

```bash
cd macro-server
docker compose up --build        # Postgres + Redis + API (migrations + seed on boot)
# API: http://localhost:4001  ·  Docs: http://localhost:4001/api/v1/docs
```

### Modules & route prefixes

`/auth` · `/users` · `/settings` · `/nutrition` · `/meals` · `/diary` · `/water`
· `/weight` · `/analytics` · `/recipes` · `/meal-plans` · `/notifications` ·
`/admin` · `/health` · `/api/v1/docs`

See [docs/REACT_NATIVE_INTEGRATION.md](docs/REACT_NATIVE_INTEGRATION.md) for the app wiring.

### Profile & settings endpoints

| Method | Path | Purpose |
| --- | --- | --- |
| GET | `/api/v1/users/me` | Rich profile (metric+imperial, age, completion %) |
| PATCH | `/api/v1/users/me` | Update profile (mass-assignment-safe, strict) |
| POST | `/api/v1/users/me/deactivate` | Deactivate account (password required) |
| DELETE | `/api/v1/users/me` | Hard-delete account (password required) |
| GET | `/api/v1/settings` | Calorie/water goals (frontend-consumed) |
| PATCH | `/api/v1/settings` | Update calorie/water goals |

All routes are authenticated and self-scoped (`req.user.id`) — baseline IDOR protection.

### Auth endpoints (`/api/v1/auth`)

| Method | Path | Auth | Purpose |
| --- | --- | --- | --- |
| POST | `/register` | — | Create account → session |
| POST | `/login` | — | Login (brute-force lockout) → session |
| POST | `/refresh` | — | Rotate refresh token → session |
| POST | `/logout` | — | Revoke a refresh token |
| POST | `/verify-email` | — | Verify email via token |
| POST | `/resend-verification` | — | Resend verification (generic reply) |
| POST | `/forgot-password` | — | Start reset (generic reply) |
| POST | `/reset-password` | — | Reset via token |
| GET | `/me` | ✅ | Current user |
| GET | `/sessions` | ✅ | List active sessions/devices |
| POST | `/logout-all` | ✅ | Revoke all sessions |
| POST | `/change-password` | ✅ | Change password |

Security: Argon2id hashing, access JWT (15m) + rotating hashed refresh tokens with reuse detection, per-account lockout, purpose-scoped single-use email/reset tokens, anti-enumeration responses, `authenticate` + `requireRole` middleware, audit logging. Dev has no SMTP → verification/reset emails are logged.
