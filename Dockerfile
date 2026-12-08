# Build dependencies and assets in Linux; local node_modules and dist are ignored.
FROM harbor.qihoo.net/xny-ztzcb-finer-library/fw-node:24.21.0 AS build

WORKDIR /app

# The build script invokes pnpm again, so enable its Corepack shim as well.
RUN corepack enable
COPY package.json pnpm-lock.yaml pnpm-workspace.yaml ./
COPY shared/survival-engine/package.json ./shared/survival-engine/package.json
COPY frontend/game/package.json ./frontend/game/package.json
COPY frontend/admin/package.json ./frontend/admin/package.json
COPY backend/game/package.json ./backend/game/package.json
RUN corepack pnpm@11.25.0 install --frozen-lockfile

COPY shared/ ./shared/
COPY frontend/game/ ./frontend/game/
COPY backend/game/ ./backend/game/
RUN corepack pnpm@11.25.0 run build:game

FROM harbor.qihoo.net/xny-ztzcb-finer-library/fw-node:24.21.0-slim AS runtime

WORKDIR /app

ENV NODE_ENV=production \
    HOST=0.0.0.0 \
    PORT=80

# tsx is a devDependency used by the production server; retain the Linux install.
COPY --from=build /app/package.json ./package.json
COPY --from=build /app/node_modules ./node_modules
COPY --from=build /app/backend/game ./backend/game
COPY --from=build /app/frontend/game/dist ./frontend/game/dist
# Preserve the target of pnpm's workspace link without shipping engine tests.
COPY --from=build /app/shared/survival-engine/package.json ./shared/survival-engine/package.json
COPY --from=build /app/shared/survival-engine/dist ./shared/survival-engine/dist

EXPOSE 80

CMD ["node", "--import", "tsx", "backend/game/index.ts"]
