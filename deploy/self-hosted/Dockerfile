ARG NODE_IMAGE=public.ecr.aws/docker/library/node@sha256:dc26ae92c9fb15cf6b1d63e20f0944b2efe0f115b20e00be48fb23fceb061c54

FROM ${NODE_IMAGE} AS build

WORKDIR /app
RUN corepack enable
COPY package.json pnpm-lock.yaml pnpm-workspace.yaml ./
COPY shared/survival-engine/package.json ./shared/survival-engine/package.json
COPY frontend/game/package.json ./frontend/game/package.json
COPY frontend/admin/package.json ./frontend/admin/package.json
COPY backend/game/package.json ./backend/game/package.json
RUN pnpm install --frozen-lockfile

COPY shared/ ./shared/
COPY frontend/game/ ./frontend/game/
COPY backend/game/ ./backend/game/
RUN pnpm run build:game

FROM ${NODE_IMAGE} AS runtime

WORKDIR /app
ENV NODE_ENV=production HOST=0.0.0.0 PORT=8080
ARG GIT_COMMIT
LABEL org.opencontainers.image.revision=$GIT_COMMIT

# The server runs through tsx. Preserve its pnpm links and the engine workspace.
COPY --from=build /app/package.json ./package.json
COPY --from=build /app/node_modules ./node_modules
COPY --from=build /app/backend/game ./backend/game
COPY --from=build /app/frontend/game/dist ./frontend/game/dist
COPY --from=build /app/shared/survival-engine/package.json ./shared/survival-engine/package.json
COPY --from=build /app/shared/survival-engine/dist ./shared/survival-engine/dist

USER node
EXPOSE 8080
CMD ["node", "--import", "tsx", "backend/game/index.ts"]
