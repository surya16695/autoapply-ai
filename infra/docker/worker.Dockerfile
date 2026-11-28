# syntax=docker/dockerfile:1.7
FROM node:22-alpine AS base
RUN corepack enable
WORKDIR /repo

FROM base AS build
COPY . .
RUN pnpm install --frozen-lockfile --filter @autoapply/worker... && pnpm --filter @autoapply/db exec prisma generate

FROM node:22-alpine AS runtime
WORKDIR /repo
ENV NODE_ENV=production
RUN addgroup -S app && adduser -S app -G app
COPY --from=build --chown=app:app /repo /repo
USER app
# WORKER_ROLES selects queues: ai | ingest | match | apply | notify (comma-separated) or all
CMD ["node", "--import", "tsx", "apps/worker/src/main.ts"]
