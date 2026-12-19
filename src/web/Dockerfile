# 226os web image (ADR-0006): Vite build served by an unprivileged nginx on 8080.
# Build from the repository root: docker build -f src/web/Dockerfile -t 226os-web .

# node:26-alpine (Node 26.13.1; .nvmrc says 26). Node 26 no longer bundles corepack, so a pinned
# corepack is installed, then pnpm itself is resolved from the packageManager field.
FROM node:26-alpine@sha256:6bd9ab43c0ec0190ca7b2d193906cb8b7edf6e7f4afa43ddeccd6452710bffb5 AS build
RUN npm install --global --ignore-scripts corepack@0.36.0 && corepack enable
ENV COREPACK_ENABLE_DOWNLOAD_PROMPT=0 CI=true
WORKDIR /repo
COPY package.json pnpm-lock.yaml pnpm-workspace.yaml ./
COPY src/web/package.json src/web/
RUN pnpm install --frozen-lockfile --filter web...
COPY src/web src/web
COPY api api
RUN pnpm --filter web build

# nginx:stable-alpine-slim (nginx 1.30.9, alpine 3.24.4, uid 101). Replaces nginxinc/nginx-unprivileged on
# 2026-12-19: that image was not republished after 1.30.6, whose 2 HIGH and 4 CRITICAL CVEs `apk upgrade` cannot
# fix because it pins the nginx package. Nothing here needs root: nginx.conf keeps the pid and the temp files in
# /tmp, listens on 8080, and USER is set below. The slim variant also leaves out the modules we do not load.
# `apk upgrade` takes the Alpine fixes published after the digest. Trade-off: two builds of the same commit can
# differ; the final image is recorded by digest at build, and image-scan.sh gates it.
FROM nginx:stable-alpine-slim@sha256:2192246648c6f5e77d39051cc572201eca0eb006a4bad0347eeab4768415b682 AS web
USER root
# Applies the OS-package fixes described above; --no-cache keeps the apk index out of the image.
RUN apk upgrade --no-cache
ARG VCS_REF=unknown
LABEL org.opencontainers.image.title="226os-web" org.opencontainers.image.revision="${VCS_REF}"
COPY src/web/nginx/nginx.conf /etc/nginx/nginx.conf
COPY src/web/nginx/security-headers.conf /etc/nginx/security-headers.conf
COPY --from=build /repo/src/web/dist /usr/share/nginx/html
# uid:gid of the nginx user in the base image, not root; EXPOSE is documentation only, compose decides what is published.
USER 101:101
EXPOSE 8080
HEALTHCHECK --interval=15s --timeout=3s --start-period=5s --retries=3 \
  CMD ["wget", "-q", "-O", "/dev/null", "http://127.0.0.1:8080/"]
