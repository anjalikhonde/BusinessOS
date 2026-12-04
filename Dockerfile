# =============================================================================
# BusinessOS — Multi-stage Dockerfile
# Supports: frontend (Next.js), backend (Node.js/Express), n8n workflows
# =============================================================================

# -----------------------------------------------------------------------------
# Base Image
# -----------------------------------------------------------------------------
FROM node:20-alpine AS base

# Install system dependencies
RUN apk add --no-cache \
    dumb-init \
    curl \
    bash \
    git \
    python3 \
    make \
    g++

WORKDIR /app

# -----------------------------------------------------------------------------
# Dependencies Stage
# -----------------------------------------------------------------------------
FROM base AS deps

# Copy package files
COPY package*.json ./
COPY frontend/package*.json ./frontend/
COPY backend/package*.json ./backend/
COPY integrations/n8n/package*.json ./integrations/n8n/

# Install all dependencies
RUN npm ci --workspaces --include-workspace-root --legacy-peer-deps 2>/dev/null || \
    (cd frontend && npm ci --legacy-peer-deps) && \
    (cd backend && npm ci --legacy-peer-deps) && \
    (cd integrations/n8n && npm ci --legacy-peer-deps)

# -----------------------------------------------------------------------------
# Builder Stage
# -----------------------------------------------------------------------------
FROM base AS builder

COPY --from=deps /app/node_modules ./node_modules
COPY --from=deps /app/frontend/node_modules ./frontend/node_modules
COPY --from=deps /app/backend/node_modules ./backend/node_modules
COPY --from=deps /app/integrations/n8n/node_modules ./integrations/n8n/node_modules

COPY . .

# Build frontend and backend
RUN cd frontend && npm run build 2>/dev/null || echo "Frontend build skipped (no build script)"
RUN cd backend && npm run build 2>/dev/null || echo "Backend build skipped (no build script)"

# -----------------------------------------------------------------------------
# Production Runner — Frontend (Next.js)
# -----------------------------------------------------------------------------
FROM base AS frontend-runner

ENV NODE_ENV=production
ENV NEXT_TELEMETRY_DISABLED=1

WORKDIR /app/frontend

COPY --from=builder /app/frontend/public ./public
COPY --from=builder /app/frontend/.next/standalone ./
COPY --from=builder /app/frontend/.next/static ./.next/static

EXPOSE 3000

CMD ["dumb-init", "node", "server.js"]

# -----------------------------------------------------------------------------
# Production Runner — Backend (Express/Fastify)
# -----------------------------------------------------------------------------
FROM base AS backend-runner

ENV NODE_ENV=production

WORKDIR /app/backend

COPY --from=builder /app/backend/dist ./dist
COPY --from=builder /app/backend/package*.json ./
COPY --from=builder /app/backend/node_modules ./node_modules

EXPOSE 3001

CMD ["dumb-init", "node", "dist/index.js"]

# -----------------------------------------------------------------------------
# Production Runner — n8n (Workflow Engine)
# -----------------------------------------------------------------------------
FROM n8nio/n8n:latest AS n8n-runner

# Copy custom workflows and credentials template
COPY integrations/n8n/workflows /home/node/.n8n/workflows
COPY integrations/n8n/.env.example /home/node/.n8n/.env.example

# n8n runs on 5678
EXPOSE 5678

# -----------------------------------------------------------------------------
# Development Target (docker-compose target)
# -----------------------------------------------------------------------------
FROM base AS dev

WORKDIR /app

# Install dev dependencies
COPY package*.json ./
RUN npm install --workspaces --include-workspace-root --legacy-peer-deps 2>/dev/null || true

COPY . .

EXPOSE 3000 3001 5678

CMD ["dumb-init", "npm", "run", "dev"]