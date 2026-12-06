FROM node:24-alpine

WORKDIR /app

# Install production dependencies first for better layer caching
COPY package.json package-lock.json* ./
RUN npm install --omit=dev

# Copy application source
COPY src ./src
COPY public ./public

# Prepare persistent data directory for SQLite
RUN mkdir -p /data && chown -R node:node /app /data

USER node

ENV NODE_ENV=production
ENV PORT=13379
ENV DATA_DIR=/data

EXPOSE 13379

HEALTHCHECK --interval=30s --timeout=5s --start-period=10s --retries=3 \
  CMD wget -qO- http://127.0.0.1:13379/api/health || exit 1

CMD ["node", "src/server.js"]
