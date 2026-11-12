# Build dependencies and assets in Linux; local node_modules and dist are ignored.
FROM harbor.qihoo.net/xny-ztzcb-finer-library/fw-node:24.21.0 AS build

WORKDIR /app

# The build script invokes pnpm again, so enable its Corepack shim as well.
RUN corepack enable
COPY package.json pnpm-lock.yaml pnpm-workspace.yaml ./
COPY src/survival/engine/package.json ./src/survival/engine/package.json
RUN corepack pnpm@11.25.0 install --frozen-lockfile

COPY . .
RUN corepack pnpm@11.25.0 run build

FROM harbor.qihoo.net/xny-ztzcb-finer-library/fw-node:24.21.0-slim AS runtime

WORKDIR /app

ENV NODE_ENV=production \
    HOST=0.0.0.0 \
    PORT=80

# tsx is a devDependency used by the production server; retain the Linux install.
COPY --from=build /app/package.json ./package.json
COPY --from=build /app/node_modules ./node_modules
COPY --from=build /app/server ./server
COPY --from=build /app/dist ./dist
# Preserve the target of pnpm's workspace link without shipping engine tests.
COPY --from=build /app/src/survival/engine/package.json ./src/survival/engine/package.json
COPY --from=build /app/src/survival/engine/dist ./src/survival/engine/dist

EXPOSE 80

CMD ["node", "--import", "tsx", "server/index.ts"]
