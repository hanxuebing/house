ARG NODE_IMAGE=public.ecr.aws/docker/library/node@sha256:dc26ae92c9fb15cf6b1d63e20f0944b2efe0f115b20e00be48fb23fceb061c54

FROM ${NODE_IMAGE} AS build

WORKDIR /app
RUN corepack enable
COPY package.json pnpm-lock.yaml pnpm-workspace.yaml ./
COPY src/survival/engine/package.json ./src/survival/engine/package.json
RUN pnpm install --frozen-lockfile

COPY . .
RUN pnpm run build

FROM ${NODE_IMAGE} AS runtime

WORKDIR /app
ENV NODE_ENV=production HOST=0.0.0.0 PORT=8080
ARG GIT_COMMIT
LABEL org.opencontainers.image.revision=$GIT_COMMIT

# The server runs through tsx. Preserve its pnpm links and the engine workspace.
COPY --from=build /app/package.json ./package.json
COPY --from=build /app/node_modules ./node_modules
COPY --from=build /app/server ./server
COPY --from=build /app/dist ./dist
COPY --from=build /app/src/survival/engine/package.json ./src/survival/engine/package.json
COPY --from=build /app/src/survival/engine/dist ./src/survival/engine/dist

USER node
EXPOSE 8080
CMD ["node", "--import", "tsx", "server/index.ts"]
