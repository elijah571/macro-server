# syntax=docker/dockerfile:1

# ---- Base: Debian-slim Node 24 (reliable Prisma + native argon2) ----
FROM node:24-slim AS base
WORKDIR /app
# openssl is required by the Prisma query engine.
RUN apt-get update && apt-get install -y --no-install-recommends openssl \
  && rm -rf /var/lib/apt/lists/*

# ---- Build: install all deps, generate client, compile TypeScript ----
FROM base AS build
COPY package*.json ./
RUN npm ci
COPY tsconfig*.json ./
COPY prisma ./prisma
COPY src ./src
# `build` runs `prisma generate && tsc -p tsconfig.build.json`.
RUN npm run build

# ---- Runtime: copy built artifacts + resolved node_modules ----
FROM base AS runtime
ENV NODE_ENV=production
# Carry over node_modules (includes the generated Prisma client, engines,
# the compiled argon2 native addon, and the Prisma CLI used for migrations).
COPY --from=build /app/node_modules ./node_modules
COPY --from=build /app/dist ./dist
COPY --from=build /app/src ./src
COPY --from=build /app/package*.json ./
COPY --from=build /app/prisma ./prisma

# Run as the unprivileged built-in `node` user.
USER node
EXPOSE 4000

# Default command (compose overrides to run migrations + seed first).
CMD ["node", "dist/server.js"]
