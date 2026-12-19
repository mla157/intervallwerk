# syntax=docker/dockerfile:1
# Internal OpenCode Go / OpenAI-compatible header-injection sidecar.
# Dependency-free: only server.js is copied, so there is no npm install step.

FROM node:24-alpine

WORKDIR /app

ENV NODE_ENV=production \
    PORT=8080

COPY --chown=node:node server.js ./server.js

# Run as the unprivileged "node" user that ships with the official image.
USER node

# Only reachable on the internal Docker network; do not publish this port.
EXPOSE 8080

HEALTHCHECK --interval=30s --timeout=5s --start-period=5s --retries=3 CMD ["node", "-e", "fetch('http://127.0.0.1:' + (process.env.PORT || 8080) + '/health').then((r) => r.ok ? r.json() : Promise.reject(new Error('status ' + r.status))).then((b) => process.exit(b && b.ok === true ? 0 : 1)).catch(() => process.exit(1))"]

CMD ["node", "server.js"]
