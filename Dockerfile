# syntax=docker/dockerfile:1

FROM node:24-alpine AS builder
WORKDIR /build

COPY package.json package-lock.json ./
RUN npm ci

COPY tsconfig.json tsconfig.worker.json tsconfig.pages.json tsconfig.docker.json ./
COPY src ./src
COPY pages ./pages
COPY docker ./docker
COPY migrations ./migrations

RUN npm run build:docker

FROM node:24-alpine AS runner
WORKDIR /app

ENV NODE_ENV=production \
    MCP_HOST=0.0.0.0 \
    MCP_PORT=8000 \
    DB_PATH=/app/data/media-scout.sqlite \
    HTTP_TIMEOUT_MS=15000 \
    LOG_LEVEL=INFO

COPY --from=builder /build/dist/docker/server.mjs ./dist/docker/server.mjs
COPY --from=builder /build/pages/dist ./pages/dist
COPY --from=builder /build/migrations ./migrations

RUN mkdir -p /app/data && chown -R node:node /app
USER node

EXPOSE 8000

HEALTHCHECK --interval=30s --timeout=5s --start-period=10s --retries=3 \
  CMD node -e "fetch('http://127.0.0.1:' + (process.env.MCP_PORT || 8000) + '/health').then(r => process.exit(r.ok ? 0 : 1)).catch(() => process.exit(1))"

CMD ["node", "dist/docker/server.mjs"]
