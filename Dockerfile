FROM node:24-bookworm-slim AS build

WORKDIR /app
COPY package.json package-lock.json ./
RUN npm ci
COPY . .
RUN npm run build

FROM node:24-bookworm-slim AS runtime

ENV NODE_ENV=production
WORKDIR /app
COPY package.json package-lock.json ./
RUN npm ci --omit=dev && npm cache clean --force
COPY --from=build /app/dist ./dist
COPY --from=build /app/server/dist ./server/dist
COPY --from=build /app/config ./config
COPY scripts/backup-sqlite.mjs ./scripts/backup-sqlite.mjs
RUN groupadd --system --gid 10001 canvas \
  && useradd --system --uid 10001 --gid canvas --home-dir /app --shell /usr/sbin/nologin canvas \
  && mkdir -p /app/server/data /app/backups /app/config \
  && chown -R canvas:canvas /app/server/data /app/backups /app/config

EXPOSE 8788
VOLUME ["/app/server/data"]
USER canvas
HEALTHCHECK --interval=30s --timeout=5s --start-period=20s --retries=3 \
  CMD ["node", "-e", "fetch('http://127.0.0.1:8788/api/health').then(r=>{if(!r.ok)process.exit(1)}).catch(()=>process.exit(1))"]
CMD ["npm", "run", "start:business-server"]
