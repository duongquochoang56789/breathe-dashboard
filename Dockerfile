FROM node:24-alpine

WORKDIR /app

COPY --chown=node:node auth.mjs server.mjs ./
COPY --chown=node:node public ./public
COPY --chown=node:node scripts ./scripts

RUN mkdir -p /app/data /app/backups \
  && chown -R node:node /app/data /app/backups \
  && chmod 700 /app/data /app/backups \
  && chmod +x /app/scripts/backup.sh

USER node

ENV NODE_ENV=production \
    PORT=4173 \
    ALLOW_LOCAL_ORIGIN=1

EXPOSE 4173

VOLUME ["/app/data", "/app/backups"]

HEALTHCHECK --interval=30s --timeout=5s --start-period=5s --retries=3 \
  CMD node -e "fetch('http://127.0.0.1:' + (process.env.PORT || 4173) + '/api/health').then(r => process.exit(r.ok ? 0 : 1)).catch(() => process.exit(1))"

CMD ["node", "server.mjs"]
