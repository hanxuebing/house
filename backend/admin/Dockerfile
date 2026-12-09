ARG NODE_IMAGE=public.ecr.aws/docker/library/node@sha256:dc26ae92c9fb15cf6b1d63e20f0944b2efe0f115b20e00be48fb23fceb061c54
ARG GO_IMAGE=public.ecr.aws/docker/library/golang:1.27.4-alpine

FROM ${NODE_IMAGE} AS web-builder
WORKDIR /app
RUN corepack enable
COPY package.json pnpm-lock.yaml pnpm-workspace.yaml ./
COPY shared/survival-engine/package.json ./shared/survival-engine/package.json
COPY frontend/game/package.json ./frontend/game/package.json
COPY frontend/admin/package.json ./frontend/admin/package.json
COPY backend/game/package.json ./backend/game/package.json
RUN pnpm install --frozen-lockfile --filter @district17/survival-engine --filter @district17/admin-web

COPY shared/survival-engine ./shared/survival-engine
COPY scripts/export-content.mjs ./scripts/export-content.mjs
COPY frontend/admin ./frontend/admin
RUN pnpm --filter @district17/survival-engine build \
 && node scripts/export-content.mjs /tmp/content.json \
 && pnpm --filter @district17/admin-web build

FROM ${GO_IMAGE} AS go-builder
WORKDIR /src
ARG GOPROXY=https://goproxy.cn,https://proxy.golang.org,direct
COPY backend/admin/go.mod backend/admin/go.sum ./
RUN go mod download
COPY backend/admin/ ./
RUN CGO_ENABLED=0 go test -tags=nomsgpack ./... && CGO_ENABLED=0 go build -tags=nomsgpack -trimpath -o /out/admin .

FROM scratch
ARG GIT_COMMIT
LABEL org.opencontainers.image.revision=$GIT_COMMIT
COPY --from=go-builder /out/admin /admin
COPY --from=web-builder /tmp/content.json /content.json
COPY --from=web-builder /app/frontend/admin/dist /web
USER 65532:65532
ENV CONTENT_CATALOG=/content.json ADMIN_WEB_ROOT=/web LISTEN_ADDR=:4180 GIN_MODE=release
EXPOSE 4180
ENTRYPOINT ["/admin"]
