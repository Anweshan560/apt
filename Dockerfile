# ---- build the client -------------------------------------------------------
FROM node:22-alpine AS build
WORKDIR /app

# Copy the manifests first so the dependency layer is cached across code edits.
COPY package.json package-lock.json ./
RUN npm ci

COPY . .
RUN npm run build

# ---- run --------------------------------------------------------------------
FROM node:22-alpine AS runtime
WORKDIR /app
ENV NODE_ENV=production

# Production dependencies only: no Vite, no test runner, smaller attack surface.
COPY package.json package-lock.json ./
RUN npm ci --omit=dev && npm cache clean --force

COPY server ./server
COPY --from=build /app/dist ./dist

# The database lives on a volume, owned by the unprivileged user the app runs as.
RUN mkdir -p /app/data && chown -R node:node /app
USER node
VOLUME ["/app/data"]

ENV PORT=3000 DATABASE_FILE=/app/data/estate.sqlite BACKUP_DIR=/app/data/backups
EXPOSE 3000

# Compose and orchestrators restart on a failing check rather than serving errors.
HEALTHCHECK --interval=30s --timeout=3s --start-period=10s --retries=3 \
  CMD node -e "fetch('http://127.0.0.1:'+(process.env.PORT||3000)+'/api/health').then(r=>process.exit(r.ok?0:1)).catch(()=>process.exit(1))"

# Straight to node, no shell: signals reach the process so shutdown is graceful.
CMD ["node", "server/index.js"]
