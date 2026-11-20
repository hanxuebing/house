ARG GAME_IMAGE
ARG GO_IMAGE=public.ecr.aws/docker/library/golang:1.27.4-alpine
FROM ${GAME_IMAGE} AS catalog
# Vite writes temporary files under the inherited, root-owned node_modules.
USER root
WORKDIR /app
COPY scripts/export-content.mjs scripts/export-content.mjs
RUN node scripts/export-content.mjs /tmp/content.json
COPY server/admin/web ./server/admin/web
RUN node node_modules/vue-tsc/bin/vue-tsc.js --noEmit -p server/admin/web/tsconfig.json \
 && node node_modules/vite/bin/vite.js build server/admin/web

FROM ${GO_IMAGE} AS builder
WORKDIR /src
ARG GOPROXY=https://goproxy.cn,https://proxy.golang.org,direct
COPY server/admin/go.mod server/admin/go.sum ./
RUN go mod download
COPY server/admin/ ./
RUN CGO_ENABLED=0 go test -tags=nomsgpack ./... && CGO_ENABLED=0 go build -tags=nomsgpack -trimpath -o /out/admin .

FROM scratch
ARG GIT_COMMIT
LABEL org.opencontainers.image.revision=$GIT_COMMIT
COPY --from=builder /out/admin /admin
COPY --from=catalog /tmp/content.json /content.json
COPY --from=catalog /app/server/admin/web/dist /web
USER 65532:65532
ENV CONTENT_CATALOG=/content.json ADMIN_WEB_ROOT=/web LISTEN_ADDR=:4180 GIN_MODE=release
EXPOSE 4180
ENTRYPOINT ["/admin"]
