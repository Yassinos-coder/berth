# Build context is the repo root (see docker-compose.prod.yml).
# syntax=docker/dockerfile:1
FROM node:26-bookworm-slim AS base
RUN apt-get update \
 && apt-get install -y --no-install-recommends openssl ca-certificates \
 && rm -rf /var/lib/apt/lists/*

# Bun installs and builds; the runtime image runs on Node alone.
FROM base AS bun
COPY --from=oven/bun:1.4.3 /usr/local/bin/bun /usr/local/bin/bun
RUN ln -s /usr/local/bin/bun /usr/local/bin/bunx

# Every workspace manifest is copied because the lockfile lists them all;
# `--filter` then decides which of them actually get installed.
FROM bun AS manifests
WORKDIR /repo
COPY package.json bun.lock bunfig.toml ./
COPY packages/protocol/package.json packages/protocol/
COPY packages/config/package.json packages/config/
COPY packages/mcp-core/package.json packages/mcp-core/
COPY apps/berth-server/package.json apps/berth-server/
COPY apps/berth-ui/package.json apps/berth-ui/
COPY apps/berth-landing-page/package.json apps/berth-landing-page/
COPY apps/berth-docs/package.json apps/berth-docs/
COPY packages/cli/package.json packages/cli/

FROM manifests AS build
RUN bun install --frozen-lockfile
COPY packages/protocol packages/protocol
COPY packages/config packages/config
COPY packages/mcp-core packages/mcp-core
COPY apps/berth-server apps/berth-server
RUN bun --filter @berth/protocol build \
 && bun --filter @berth/config build \
 && bun --filter @berth/mcp-core build \
 && bun --filter @berth/server prisma:generate \
 && bun --filter @berth/server build

# Only the server's runtime dependencies. `prisma` is one of them: the
# entrypoint runs `prisma migrate deploy` on every start.
FROM manifests AS prod-deps
RUN bun install --production --filter @berth/server
COPY apps/berth-server/prisma apps/berth-server/prisma
COPY apps/berth-server/prisma.config.ts apps/berth-server/
RUN cd apps/berth-server && bunx prisma generate

FROM base AS runtime
ARG BERTH_COMMIT=""
ENV NODE_ENV=production
ENV BERTH_COMMIT=${BERTH_COMMIT}
WORKDIR /repo
# The root package.json carries the Berth release the panel reports.
COPY --from=prod-deps /repo/package.json ./
COPY --from=prod-deps /repo/node_modules node_modules
COPY --from=build /repo/packages/protocol/package.json packages/protocol/
COPY --from=build /repo/packages/protocol/dist packages/protocol/dist
COPY --from=build /repo/packages/config/package.json packages/config/
COPY --from=build /repo/packages/config/dist packages/config/dist
COPY --from=prod-deps /repo/packages/config/node_modules packages/config/node_modules
COPY --from=build /repo/packages/mcp-core/package.json packages/mcp-core/
COPY --from=build /repo/packages/mcp-core/dist packages/mcp-core/dist
COPY --from=prod-deps /repo/packages/mcp-core/node_modules packages/mcp-core/node_modules
COPY --from=prod-deps /repo/apps/berth-server apps/berth-server
COPY --from=build /repo/apps/berth-server/dist apps/berth-server/dist
WORKDIR /repo/apps/berth-server
COPY apps/berth-server/docker-entrypoint.sh /usr/local/bin/entrypoint.sh
RUN chmod +x /usr/local/bin/entrypoint.sh
EXPOSE 4000 4443
ENTRYPOINT ["/usr/local/bin/entrypoint.sh"]
