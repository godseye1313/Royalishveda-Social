# ─────────────────────────────────────────────────────────────────────────────
# RoyalishVeda — Cloud Run Worker Dockerfile
# ─────────────────────────────────────────────────────────────────────────────
# Base: Node 20 Alpine (smallest secure image)
# Extras: ffmpeg (video compression for Instagram/TikTok size limits)
# Port:   8080 (Cloud Run default)
# ─────────────────────────────────────────────────────────────────────────────

FROM node:20-alpine AS base

# Install ffmpeg for video compression
RUN apk add --no-cache ffmpeg

WORKDIR /app

# ─── Dependencies Layer (cached unless package.json changes) ─────────────────
FROM base AS deps
COPY package*.json ./
RUN npm install --omit=dev --ignore-scripts

# ─── Build Layer (TypeScript compilation) ────────────────────────────────────
FROM base AS builder
COPY package*.json tsconfig.json ./
RUN npm install
COPY . .
RUN npm run build

# ─── Production Image ─────────────────────────────────────────────────────────
FROM base AS runner

# Create non-root user for security
RUN addgroup --system --gid 1001 nodejs && \
    adduser --system --uid 1001 agentworker

# Copy production deps + compiled output
COPY --from=deps /app/node_modules ./node_modules
COPY --from=builder /app/dist ./dist
COPY --from=builder /app/server.js ./server.js
COPY --from=builder /app/package.json ./package.json

USER agentworker

EXPOSE 8080

ENV NODE_ENV=production
ENV PORT=8080

# Cloud Run health check
HEALTHCHECK --interval=30s --timeout=10s --start-period=10s --retries=3 \
  CMD wget -qO- http://localhost:8080/health || exit 1

CMD ["node", "server.js"]
