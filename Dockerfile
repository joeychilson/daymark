# Everything built here is plain JavaScript, so one build serves every kind of processor.
FROM --platform=$BUILDPLATFORM oven/bun:1.4.5-slim AS base
WORKDIR /app
COPY package.json bun.lock ./

FROM base AS build
RUN bun install --frozen-lockfile --ignore-scripts
COPY build.ts ./
COPY src ./src
COPY public ./public
COPY web ./web
RUN bun --no-env-file build.ts

FROM base AS dependencies
RUN bun install --frozen-lockfile --production --ignore-scripts

FROM oven/bun:1.4.5-slim
LABEL org.opencontainers.image.source=https://github.com/joeychilson/daymark
WORKDIR /app
COPY --from=dependencies /app/node_modules ./node_modules
COPY --from=build /app/dist ./dist
COPY src ./src
ENV DATA_DIR=/data/daymark
USER root
# Railway mounts the volume as root. Only the private database directory needs writable permissions.
CMD ["sh", "-ec", "install -d -o bun -g bun -m 700 /data/daymark && exec setpriv --reuid=bun --regid=bun --clear-groups --no-new-privs bun --no-env-file src/server.ts"]
