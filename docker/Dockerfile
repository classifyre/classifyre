# syntax=docker/dockerfile:1.7
#
# Classifyre all-in-one — the whole product in one container.
#
# For trying Classifyre out on a laptop, and for small single-host
# installs. It is NOT the production path: for that, use the Helm chart, which
# runs this same code as separate api / worker / web / CLI-Job workloads.
#
# ── Nothing of Classifyre is built here ─────────────────────────────────────────────────────
# This file only assembles. Every artifact it needs is produced outside it, by
# the GitHub Actions workflow (or by hand — see docker/README.md):
#
#   <ns>/api:<tag>   → /app          the compiled API, its node_modules, Prisma
#   <ns>/web:<tag>   → /app/web      the built Next.js standalone server
#   <ns>/cli:<tag>   → /app/apps/cli the Python venv and sources
#   build-context `models` → the pre-fetched embedding model
#   build-context `iam`    → helm/classifyre/files/iam: the realm setup and
#                            the identity server's theme, the same files the
#                            Helm chart ships, so both look and behave alike
#
# Composing the three published service images, rather than re-building from
# source, is what keeps this image and the Kubernetes ones provably identical:
# there is exactly one build of the application, and both distributions ship it.
#
# All of it is built on Debian 13 (glibc 2.41), and this image and the cli's are
# Ubuntu 26.04 (glibc 2.43), so the Prisma engines (debian-openssl-3.0.x) and the
# native Python wheels move across unchanged.
#
# ── Versions ──────────────────────────────────────────────────────────────────
# Base images are pinned as literal `FROM` tags so Dependabot can see and bump
# them (see .github/dependabot.yml — they are grouped with the root Dockerfile's
# into a single PR). Two pins it cannot reach are ARGs below.
#
# The Python and Node majors are NOT free choices: the CLI's virtualenv is built
# against Python 3.12, and the API's native addons (Prisma's query engine,
# onnxruntime) are compiled for Node 24's ABI. Track patch releases within those
# majors; changing a major means changing the service images first.

ARG BASE_TAG=latest
ARG IMAGE_NS=classifyre

# Not Dependabot-updatable: a GitHub release tarball fetched by curl, and an apt
# repository. Check them when touching this file.
#   s6-overlay https://github.com/just-containers/s6-overlay/releases
#   postgres   https://www.postgresql.org/support/versioning/
ARG S6_OVERLAY_VERSION=3.2.3.2
ARG PG_MAJOR=18

# ── Sources of binaries (Dependabot keeps these current) ──────────────────────
FROM ghcr.io/astral-sh/uv:0.14.0 AS uv-bin
# Caddy, compiled from its released version (docker/caddy/go.mod): its own
# binaries keep the Go they were built with, and every later fix in Go shows up
# as a vulnerability of this image until Caddy's next release.
FROM --platform=$BUILDPLATFORM golang:1.27.5-trixie AS caddy-bin
ARG TARGETARCH
WORKDIR /src
COPY caddy/ ./
RUN CGO_ENABLED=0 GOARCH="${TARGETARCH}" go build -mod=readonly -trimpath -ldflags="-s -w" -o /usr/bin/caddy .
FROM node:24.24.0-trixie-slim AS node-bin
FROM python:3.12.16-slim-trixie AS python-bin
# Drop pip and ensurepip's bundled wheel: uv handles every package install.
RUN rm -rf /usr/local/lib/python3.12/site-packages/pip* \
           /usr/local/lib/python3.12/ensurepip \
           /usr/local/bin/pip*
# The identity server: the stock distribution, the same version as the Helm
# chart's iam.image.tag (scripts/check-keycloak-version.sh keeps them equal),
# run on a Java 21 runtime. Temurin builds against an old glibc, so its JRE
# runs on this base unchanged.
FROM quay.io/keycloak/keycloak:26.8.4-2 AS keycloak-bin
FROM eclipse-temurin:21.0.13.1_2-jre AS jre-bin
# pgvector: copied from the official image, matching docker/postgres/Dockerfile
# (scripts/check-postgres-versions.sh keeps them equal) so Dependabot tracks it
# and the all-in-one image never drifts silently to an unpinned apt version.
FROM pgvector/pgvector:1.0.0-pg18-trixie AS pgvector-bin

# ── The application, already built ────────────────────────────────────────────
FROM ${IMAGE_NS}/api:${BASE_TAG} AS api-image
FROM ${IMAGE_NS}/web:${BASE_TAG} AS web-image
FROM ${IMAGE_NS}/cli:${BASE_TAG} AS cli-image

# The embedding model, fetched outside this build and injected as a context:
#   --build-context models=<dir>
# Baking it is what lets EMBEDDING_ALLOW_REMOTE_MODELS default to false: the
# first scan embeds immediately, offline, instead of blocking on a download.
FROM models AS models-source

# Realm setup and theme, injected as a context: --build-context iam=helm/classifyre/files/iam
FROM iam AS iam-source

# Pre-build Keycloak's optimized Quarkus image and install the Classifyre theme
# in a dedicated builder stage so `runtime` copies `/opt/keycloak` in a single
# layer with final ownership (avoids ~176 MB copy-on-write layer duplication).
FROM eclipse-temurin:21.0.13.1_2-jre AS keycloak-builder
COPY --from=keycloak-bin /opt/keycloak /opt/keycloak
COPY --from=iam-source theme /opt/classifyre/iam/theme
COPY rootfs/opt/classifyre/install-iam-theme.sh /opt/classifyre/install-iam-theme.sh
RUN set -eux; \
    /opt/keycloak/bin/kc.sh build --db=postgres --http-relative-path=/iam --cache=local; \
    bash /opt/classifyre/install-iam-theme.sh \
      /opt/classifyre/iam/theme /opt/keycloak/themes/classifyre; \
    mkdir -p /opt/keycloak/data

# ── runtime ───────────────────────────────────────────────────────────────────
# Based on the same Ubuntu LTS the CLI image is, with the same Python copied in, so
# the virtualenv's interpreter, its symlinks and every native wheel it carries
# are the ones they were built for.
FROM ubuntu:26.04 AS runtime

ARG TARGETARCH
ARG PG_MAJOR
ARG S6_OVERLAY_VERSION

ENV DEBIAN_FRONTEND=noninteractive \
    NODE_ENV=production \
    NEXT_TELEMETRY_DISABLED=1 \
    LANG=C.UTF-8 \
    PATH=/command:/usr/local/sbin:/usr/local/bin:/usr/sbin:/usr/bin:/sbin:/bin \
    PG_MAJOR=${PG_MAJOR}

COPY --from=python-bin /usr/local /usr/local

# ── System packages ───────────────────────────────────────────────────────────
# One third-party apt repository, not three: Node and Caddy are copied as
# binaries from their official images above, which both removes two repos and
# puts their versions where Dependabot can see them. PostgreSQL has to come from
# PGDG — a server is not a binary you can copy, it needs its extension
# directory, locales and initdb scaffolding.
#
# SECURITY_REFRESH is set to the build date (build-image.yml): without it the
# layer cache would keep packages from before the latest fixes.
#
# `create_main_cluster = false` stops the postgresql package's postinst from
# initialising a cluster during the build: PGDATA is a volume, and the cluster
# is created on first boot instead.
#
# libssl … zlib1g are what the copied Python's modules are linked against.
# The X/GTK libraries are Playwright's, for the browser-driven sources.
# libgl1 + libglib2.0-0t64 are opencv's, pulled in by the OCR path. git and
# openssh-client are the Git source, which speaks the wire protocol through the
# binary rather than a REST API — without openssh-client, only http(s) remotes
# can be scanned. libstdc++6/libgcc/libatomic1 are what the copied Node binary
# links against.
#
# The libreoffice-*-nogui packages (+397 MB) are what make legacy .doc/.xls/.ppt
# readable, via `soffice --headless` (apps/cli/src/utils/legacy_office.py). They
# are unconditional, not optional: the CLI's on-demand installer handles
# *Python* dependency groups only, so a build without them turns those formats
# into an ENGINE_UNAVAILABLE finding that the person running the container has
# no way to fix. -core carries the conversion engine; writer/calc/impress carry
# the .doc / .xls / .ppt import filters — dropping any one of them silently
# turns that format back into an empty asset.
# Ubuntu's own coreutils (one file under 116 names) would fill each layer that
# updates it with 116 copies: GNU's take its place, which our scripts are made for.
# `pebble`, a service manager in Ubuntu's image that nothing here starts, is a Go
# binary with open high findings.
ARG SECURITY_REFRESH=0
RUN set -eux; \
    apt-get update; \
    apt-get install -y --no-install-recommends --allow-remove-essential coreutils-from-gnu coreutils-from-uutils-; \
    apt-get purge -y rust-coreutils; \
    rm -f /usr/bin/pebble; \
    apt-get upgrade -y --no-install-recommends; \
    apt-get install -y --no-install-recommends \
      bash ca-certificates curl gnupg procps xz-utils openssl; \
    install -d -m 0755 /etc/apt/keyrings; \
    curl -fsSL https://www.postgresql.org/media/keys/ACCC4CF8.asc \
      | gpg --dearmor -o /etc/apt/keyrings/postgresql.gpg; \
    echo "deb [signed-by=/etc/apt/keyrings/postgresql.gpg] https://apt.postgresql.org/pub/repos/apt resolute-pgdg main" \
      > /etc/apt/sources.list.d/pgdg.list; \
    mkdir -p /etc/postgresql-common; \
    echo "create_main_cluster = false" > /etc/postgresql-common/createcluster.conf; \
    apt-get update; \
    apt-get install -y --no-install-recommends \
      postgresql-${PG_MAJOR} \
      postgresql-client-${PG_MAJOR} \
      git openssh-client \
      tzdata netbase media-types \
      libssl3t64 libffi8 libsqlite3-0 libbz2-1.0 liblzma5 libreadline8t64 \
      libncursesw6 libtinfo6 libuuid1 libgdbm6t64 libdb5.3t64 libcrypt1 zlib1g \
      libstdc++6 libgcc-s1 libatomic1 \
      libgl1 libglib2.0-0t64 \
      fonts-dejavu-core fonts-liberation \
      libasound2t64 libatk-bridge2.0-0t64 libatk1.0-0t64 libatspi2.0-0t64 libcairo2 \
      libcups2t64 libdbus-1-3 libdrm2 libgbm1 libnspr4 libnss3 libpango-1.0-0 \
      libx11-6 libx11-xcb1 libxcb1 libxcomposite1 libxdamage1 libxext6 \
      libxfixes3 libxkbcommon0 libxrandr2 libxshmfence1 libxtst6 \
      libreoffice-core-nogui libreoffice-writer-nogui \
      libreoffice-calc-nogui libreoffice-impress-nogui \
      unixodbc odbc-postgresql; \
    ldconfig; \
    python3 -c "import ssl, sqlite3, bz2, lzma, zlib, ctypes, readline, curses, uuid, dbm.gnu, dbm.ndbm, hashlib"; \
    rm -rf /var/lib/apt/lists/*; \
    ssh -V; \
    HOME=/tmp/soffice-check soffice --version; rm -rf /tmp/soffice-check

COPY --from=pgvector-bin /usr/lib/postgresql/18/lib/vector.so /usr/lib/postgresql/18/lib/
COPY --from=pgvector-bin /usr/share/postgresql/18/extension/vector* /usr/share/postgresql/18/extension/
RUN ls /usr/share/postgresql/${PG_MAJOR}/extension/vector.control

# Node and Caddy as single binaries from their official images. Node needs
# nothing but the C++ runtime installed above; Caddy is a static Go binary.
COPY --from=node-bin  /usr/local/bin/node  /usr/local/bin/node
COPY --from=caddy-bin /usr/bin/caddy       /usr/local/bin/caddy

# `uv` is not optional: the API launches every scan as
# `uv run --locked --no-dev --python <venv>/bin/python -m src.main extract …`
# (apps/api/src/cli-runner/cli-runner.service.ts), and uv is also what installs
# the optional Python dependency groups on first use.
COPY --from=uv-bin /uv /uvx /usr/local/bin/

RUN set -eux; node --version; caddy version; uv --version; git --version; ssh -V

# ── Identity server ───────────────────────────────────────────────────────────
# Sign-in is always on, here too: Keycloak runs as one more supervised process,
# on loopback, behind the web app's /iam proxy exactly as in the Helm chart.
ENV JAVA_HOME=/opt/java/openjdk
COPY --from=jre-bin /opt/java/openjdk /opt/java/openjdk
COPY --from=keycloak-builder --chown=10001:10001 /opt/keycloak /opt/keycloak
COPY --from=iam-source setup-realm.sh /opt/classifyre/iam/setup-realm.sh
RUN /opt/java/openjdk/bin/java -version

# ── s6-overlay ────────────────────────────────────────────────────────────────
# One container, six processes: postgres, the identity server, api, web,
# caddy, and two one-shots (the realm setup and the first-run workspace). s6 supervises them, restarts what dies, and forwards
# signals — which is what makes `docker stop` and `docker restart` behave.
RUN set -eux; \
    case "${TARGETARCH}" in \
      amd64) s6_arch="x86_64" ;; \
      arm64) s6_arch="aarch64" ;; \
      *) echo "Unsupported TARGETARCH: ${TARGETARCH}" >&2; exit 1 ;; \
    esac; \
    base="https://github.com/just-containers/s6-overlay/releases/download/v${S6_OVERLAY_VERSION}"; \
    curl -fsSL "${base}/s6-overlay-noarch.tar.xz" -o /tmp/s6-noarch.tar.xz; \
    curl -fsSL "${base}/s6-overlay-${s6_arch}.tar.xz" -o /tmp/s6-arch.tar.xz; \
    tar -C / -Jxpf /tmp/s6-noarch.tar.xz; \
    tar -C / -Jxpf /tmp/s6-arch.tar.xz; \
    rm -f /tmp/s6-noarch.tar.xz /tmp/s6-arch.tar.xz

# ── Application payload ───────────────────────────────────────────────────────
# Order matters: the api image owns /app (node_modules + api/ + packages/), the
# web image nests under /app/web, and the CLI slots into /app/apps/cli, which
# the api image does not use. Set final ownership during COPY (--chown) instead
# of running `chown -R` afterwards, which would copy-on-write duplicate ~1.5 GB
# of CLI venv and DuckDB extension files into a second image layer.
COPY --from=api-image /app /app
COPY --from=web-image /app /app/web
COPY --from=cli-image --chown=10001:10001 /app/apps/cli /app/apps/cli
COPY --from=cli-image /opt/duckdb-extensions /opt/duckdb-extensions
# packages/schemas comes from the *cli* image, overwriting the api image's copy.
# Both carry the same files, but the CLI's uv.lock pins it as an editable path
# dependency and records its version, so `uv run --locked` — which is how the
# API launches every scan — refuses to start if the two disagree. Taking it from
# the image whose virtualenv references it makes that pair self-consistent by
# construction, instead of relying on all three images having been built from
# the same commit.
COPY --from=cli-image --chown=10001:10001 /app/packages/schemas /app/packages/schemas

ENV HOME=/home/classifyre \
    PGDATA=/var/lib/postgresql/data \
    UV_LINK_MODE=copy \
    UV_CACHE_DIR=/cache/uv \
    EMBEDDING_CACHE_DIR=/opt/classifyre/models \
    RUNNER_LOG_DIR=/var/lib/classifyre/runner-logs \
    UPLOADED_FILES_DIR=/var/lib/classifyre/uploads \
    WORKFLOW_RESULTS_DIR=/var/lib/classifyre/workflows \
    PLAYWRIGHT_BROWSERS_PATH=/var/lib/classifyre/playwright

# Immutable image content, deliberately outside every declared VOLUME below: a
# bind mount over /var/lib/classifyre would otherwise hide the model, and with
# EMBEDDING_ALLOW_REMOTE_MODELS=false there would be no way to fetch it back.
COPY --from=models-source --chown=10001:10001 / /opt/classifyre/models
COPY rootfs/ /
COPY entrypoint.sh /entrypoint.sh

# ── Users, directories, permissions ───────────────────────────────────────────
# uid 10001 matches all three service images and the chart's podSecurityContext,
# so the Prisma engines and the Python venv copied above are already owned
# correctly. s6 itself runs as root and drops to the right user per service.
#
# api-final creates /node_modules and /packages symlinks at the filesystem root,
# outside /app, so COPY did not bring them; Node's resolver and the Python
# schemas package both depend on them.
#
# HOME must be a directory uid 10001 owns, and must NOT be /tmp: LibreOffice,
# fontconfig and tldextract all resolve a cache directory from it, and a
# root-owned $HOME/.cache silently makes tldextract refetch the Public Suffix
# List over HTTP on every start.
RUN set -eux; \
    ln -sfn /app/node_modules /node_modules; \
    ln -sfn /app/packages /packages; \
    groupadd -g 10001 classifyre; \
    useradd -u 10001 -g 10001 -r -m -d /home/classifyre classifyre; \
    mkdir -p \
      "${PGDATA}" /var/run/postgresql /var/run/sql-catalog-pg \
      "${UV_CACHE_DIR}" "${EMBEDDING_CACHE_DIR}" "${RUNNER_LOG_DIR}" \
      "${UPLOADED_FILES_DIR}" "${WORKFLOW_RESULTS_DIR}" "${PLAYWRIGHT_BROWSERS_PATH}" \
      /data /var/lib/classifyre/tmp; \
    chown -R postgres:postgres /var/lib/postgresql /var/run/postgresql /var/run/sql-catalog-pg; \
    chmod 700 "${PGDATA}"; \
    chown -R 10001:10001 \
      "${UV_CACHE_DIR}" \
      "${RUNNER_LOG_DIR}" "${UPLOADED_FILES_DIR}" "${WORKFLOW_RESULTS_DIR}" "${PLAYWRIGHT_BROWSERS_PATH}" /home/classifyre \
      /var/lib/classifyre/tmp; \
    chmod +x /entrypoint.sh /opt/classifyre/*.sh; \
    find /etc/s6-overlay/s6-rc.d -type f \( -name run -o -name up -o -name finish \) -exec chmod +x {} +; \
    # Verify ODBC and every pinned DuckDB community extension (mssql,
    # oracle_scanner, …) load as the runtime user from /opt/duckdb-extensions.
    # Throwaway HOME/UV_CACHE_DIR so no build-time cache files stay behind.
    mkdir -p /tmp/duckdb-check; \
    chown 10001:10001 /tmp/duckdb-check; \
    s6-setuidgid classifyre env \
      HOME=/tmp/duckdb-check \
      UV_CACHE_DIR=/tmp/duckdb-check \
      CLASSIFYRE_DUCKDB_BAKED_EXTENSION_DIR=/opt/duckdb-extensions \
      PYTHONPATH=/app/apps/cli \
      /app/apps/cli/.venv/bin/python -c "import pyodbc; from src.utils.duckdb_engine import PINNED_EXTENSIONS, connect, load_pinned_extension; print(pyodbc.drivers()); [(load_pinned_extension(c := connect(), ext), c.close(), print(ext, 'OK')) for ext in sorted(PINNED_EXTENSIONS)]"; \
    rm -rf /tmp/duckdb-check

# ── Runtime configuration ─────────────────────────────────────────────────────
# Every value here is a default the operator can override with `docker run -e`.
# entrypoint.sh fills in the resource-dependent ones (Node heap, Postgres
# buffers, concurrency) from the container's actual limits, and never overwrites
# something already set. See README.md for the full reference.
ENV PORT_HTTP=3000 \
    API_PORT=8000 \
    WEB_PORT=3100 \
    PGPORT=5432 \
    POSTGRES_USER=postgres \
    POSTGRES_DB=classifyre \
    ENVIRONMENT=docker \
    SERVICE_ROLE=all \
    CLI_PATH=/app/apps/cli \
    VENV_PATH=/app/apps/cli/.venv \
    UV_PROJECT_ENVIRONMENT=/app/apps/cli/.venv \
    TEMP_DIR=/var/lib/classifyre/tmp \
    NEXT_PUBLIC_API_URL=/api \
    EMBEDDING_ALLOW_REMOTE_MODELS=false \
    CLASSIFYRE_CLI_AUTO_INSTALL_OPTIONAL_DEPS=1 \
    CLASSIFYRE_DUCKDB_BAKED_EXTENSION_DIR=/opt/duckdb-extensions \
    CLASSIFYRE_PLAYWRIGHT_INSTALL_WITH_DEPS=0 \
    CLASSIFYRE_BOOTSTRAP_NAMESPACE=default \
    CLASSIFYRE_ALLINONE=1 \
    IAM_PORT=8180 \
    PORT_SQL=5433 \
    S6_SERVICES_GRACETIME=20000 \
    S6_KILL_FINISH_MAXTIME=25000

# 5433: SQL connections (PostgreSQL protocol), published as -p 5433:5433. Not
# 5432: the bundled PostgreSQL holds that one inside the container, and a
# laptop often has its own on the host. Change it with PORT_SQL (inside) and
# SQL_GATEWAY_PUBLIC_PORT (what the app shows).
EXPOSE 3000 5433

# start-period is generous on purpose: a first boot initialises the database
# cluster, applies every migration, and provisions the bootstrap workspace's
# ~1,100 tables. On a slow laptop disk that is minutes, and a shorter window
# would report a perfectly healthy container as unhealthy while it works.
HEALTHCHECK --interval=30s --timeout=10s --start-period=300s --retries=5 \
  CMD curl -fsS "http://127.0.0.1:${PORT_HTTP}/api/health/ready" >/dev/null || exit 1

# The MCP Registry reads this to check that the image belongs to the entry in
# server.json: the same name there and here.
LABEL io.modelcontextprotocol.server.name="io.github.classifyre/classifyre"

VOLUME ["/var/lib/postgresql/data", "/cache/uv", "/var/lib/classifyre"]

ENTRYPOINT ["/entrypoint.sh"]
