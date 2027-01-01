# syntax=docker/dockerfile:1.7

# Base images are literal `FROM` tags, not ARGs: Dependabot cannot read
# `FROM image:${ARG}`, and these must move in step with the all-in-one image
# (docker/Dockerfile), which copies the CLI's virtualenv and the API's native
# addons out of these images. Bun is not an image: api-builder installs the
# version package.json `packageManager` names, the same one CI uses.
FROM ghcr.io/astral-sh/uv:0.14.0 AS uv-bin

# ── Pre-built artifacts injected from CI via --build-context ──────────────────
# api-dist:  compiled apps/api/dist  (arch-agnostic TypeScript→JS)
# codegen:   packages/api-client/src/generated  (arch-agnostic TypeScript)
# web-dist:  Next.js standalone + static + public (pre-built on native runner)
#
# Build locally: bun run codegen && bun run build in the repo root/, then pass:
#   --build-context api-dist=apps/api/dist
#   --build-context codegen=packages/api-client/src/generated
#   --build-context web-dist=<staged-web-dist-dir>  (see local_deployment.md)
FROM api-dist AS api-source
FROM codegen AS codegen-source
FROM web-dist AS web-source

# ── web-builder: inject pre-built Next.js standalone from CI artifact ─────────
# The web is built in the validate CI job on a native runner and uploaded as the
# web-dist artifact. This avoids bun SIGSEGV under QEMU x86_64 on Apple M-series.
# The CI staging step resolves bun's .bun/ symlinks via `cp -rL` so that
# standalone/node_modules/ contains real directories instead of dangling symlinks.
FROM busybox AS web-builder
COPY --from=web-source /standalone /repo/apps/web/.next/standalone
COPY --from=web-source /static /repo/apps/web/.next/static
COPY --from=web-source /public /repo/apps/web/public
RUN rm -f /repo/apps/web/public/_ci_dir_marker
# Bun stores packages in node_modules/.bun/<pkg@ver>/node_modules/<dep>/ but
# Node.js does not know to look there. Next.js NFT only traces static imports,
# so dynamically-required packages (styled-jsx, @swc/helpers, etc.) end up only
# in .bun/ with no top-level entry. Create top-level entries for all .bun/
# packages that are missing, then delete .bun/ to avoid duplicate files.
#
# When a package has multiple versions in .bun/ (e.g. @next/env when two
# workspaces resolve different versions), one of them can be an
# incomplete stub — only package.json, with its code files pruned as dangling
# symlinks by scripts/stage-docker-artifacts.sh. .bun/ dirs iterate in version
# order, so a stub copied first would block the real package ("skip if dst
# exists"), leaving e.g. @next/env with no dist/index.js and crashing the server.
# So treat a dir with no JS/native file as incomplete: a complete source always
# replaces an incomplete destination, regardless of iteration order.
RUN NM="/repo/apps/web/.next/standalone/node_modules" && \
  is_complete() { \
    find "$1" -type f 2>/dev/null | grep -qE '\.(js|cjs|mjs|node)$'; \
  }; \
  install_pkg() { \
    src="$1" dst="$2"; \
    [ -d "$src" ] || return 0; \
    if [ -e "$dst" ]; then \
      is_complete "$dst" && return 0; \
      is_complete "$src" || return 0; \
      rm -rf "$dst"; \
    fi; \
    cp -r "$src" "$dst"; \
  }; \
  install_scope() { \
    scope_src="$1" scope_dst="$2"; \
    [ -d "$scope_src" ] || return 0; \
    mkdir -p "$scope_dst"; \
    for pkg in "$scope_src"/*/; do \
      [ -d "$pkg" ] || continue; \
      install_pkg "$pkg" "${scope_dst}/$(basename "$pkg")"; \
    done; \
  }; \
  process_inner_nm() { \
    inner="$1"; \
    [ -d "$inner" ] || return 0; \
    for entry in "$inner"/*/; do \
      [ -d "$entry" ] || continue; \
      name="$(basename "$entry")"; \
      case "$name" in \
        @*) install_scope "$entry" "${NM}/${name}" ;; \
        *)  install_pkg  "$entry" "${NM}/${name}"  ;; \
      esac; \
    done; \
  }; \
  if [ -d "${NM}/.bun" ]; then \
    for ver_dir in "${NM}/.bun"/*/; do \
      [ -d "$ver_dir" ] || continue; \
      process_inner_nm "${ver_dir}node_modules"; \
    done; \
    rm -rf "${NM}/.bun"; \
  fi; \
  # Application code and static assets are read-only at runtime; only `.next`
  # stays writable (owner + group 0) for Next.js runtime caches on OpenShift.
  chmod -R a-w,g=rX /repo/apps/web && \
  chmod u+w,g+w /repo/apps/web/.next/standalone/apps/web/.next

# ── api-builder: install deps + generate Prisma client ────────────────────────
FROM node:24.24.0-trixie-slim AS api-builder
ARG TARGETARCH
WORKDIR /repo
RUN apt-get update \
    && apt-get install -y --no-install-recommends curl unzip ca-certificates \
    && rm -rf /var/lib/apt/lists/*
COPY package.json /tmp/root-package.json
RUN bun_version=$(sed -n 's/.*"packageManager": *"bun@\([^"]*\)".*/\1/p' /tmp/root-package.json) \
    && test -n "$bun_version" \
    && curl -fsSL https://bun.sh/install | bash -s -- "bun-v${bun_version}"
ENV PATH="/root/.bun/bin:${PATH}" \
    HUSKY=0
COPY . .
# Install only `@classifyre/api` and its workspace dependencies (`@workspace/schemas`),
# omitting devDependencies and all non-API workspaces (web, blog, docs, studio,
# marketing, documentation, e2e). Keeping dev and frontend packages out of
# `/repo/node_modules` shrinks `api-final` (and `all-in-one`) and keeps unrelated
# packages out of their SBOMs and vulnerability reports. `prisma` lives in
# `apps/api` runtime `dependencies` because workspace migrations spawn it at boot.
# Only Prisma's engine/client folders need write access at runtime; everything
# else is read-only (a-w, g=rX) so neither uid 10001 nor OpenShift's group 0
# can modify application code. Permissions are set here in the step that writes
# the files so later COPY layers never store every file a second time.
COPY --from=api-source / /repo/apps/api/dist/
RUN bun install --frozen-lockfile --production \
      --filter '@classifyre/api' --filter '@workspace/schemas' \
    && mkdir -p apps/api/node_modules packages/schemas/node_modules \
    && rm -rf apps/web apps/studio apps/marketing apps/documentation apps/e2e \
    && (cd apps/api && bun run prisma:generate) \
    && set -eux; \
       ort_arch=$(case "${TARGETARCH:-$(uname -m)}" in arm64|aarch64) echo arm64 ;; *) echo x64 ;; esac); \
       # Prune non-target OS/arch native binaries from onnxruntime-node (~240 MB saved).
       find node_modules -path '*/onnxruntime-node/bin/napi-*/*' -maxdepth 7 -mindepth 1 2>/dev/null | while read -r d; do \
         case "$d" in */linux) ;; *) rm -rf "$d" ;; esac; \
       done; \
       find node_modules -path '*/onnxruntime-node/bin/napi-*/linux/*' -maxdepth 8 -mindepth 1 2>/dev/null | while read -r d; do \
         case "$d" in */linux/"${ort_arch}") ;; *) rm -rf "$d" ;; esac; \
       done; \
       # Remove browser-only WASM & bundle artifacts from onnxruntime-web (~135 MB saved).
       find node_modules -path '*/onnxruntime-web/dist/*' \( -name '*.wasm' -o -name 'ort.all.*' -o -name 'ort.webgpu.*' -o -name 'ort.bundle.*' -o -name '*.map' \) -delete 2>/dev/null || true; \
       # Wolfi and Ubuntu runtimes are glibc; drop musl libvips (~17 MB saved).
       rm -rf node_modules/.bun/@img+sharp-libvips-linuxmusl-* node_modules/@img/sharp-libvips-linuxmusl-* 2>/dev/null || true; \
       # Prisma Studio UI, PGlite WASM assets, React, ELK and TypeScript are pulled
       # by the `prisma` CLI package solely for `prisma studio`/`prisma dev` and
       # never loaded by `prisma migrate deploy` (~100 MB saved; keep
       # `@prisma/studio-core/data/*` and `@prisma/dev/internal/*` which cli.js
       # requires statically).
       rm -rf node_modules/.bun/@prisma+studio-core@*/node_modules/@prisma/studio-core/dist/ui \
              node_modules/.bun/@prisma+dev@*/node_modules/@prisma/dev/dist/runtime-assets \
              node_modules/.bun/@electric-sql+pglite@*/node_modules/@electric-sql/pglite/dist/pglite.wasm \
              node_modules/.bun/@electric-sql+pglite@*/node_modules/@electric-sql/pglite/dist/pglite.data \
              node_modules/.bun/react-dom@* \
              node_modules/.bun/elkjs@* \
              node_modules/.bun/typescript@* 2>/dev/null || true; \
       # Drop TypeScript declarations and source maps never read at Node.js runtime (~65 MB saved).
       find node_modules -type f \( -name '*.d.ts' -o -name '*.d.cts' -o -name '*.d.mts' -o -name '*.js.map' -o -name '*.mjs.map' -o -name '*.cjs.map' \) -delete 2>/dev/null || true; \
       # Build-time gate: verify embeddings, onnxruntime-node, and Prisma migrate deploy still load cleanly.
       (cd apps/api && node -e "import('@huggingface/transformers').then(() => console.log('transformers OK'))" && node "$(node -p "require.resolve('prisma/build/index.js')")" migrate deploy --help >/dev/null) \
    && chmod -R a-w,g=rX node_modules apps/api packages/schemas \
    && find node_modules apps/api/node_modules -maxdepth 3 -type d \( -name '*prisma*' -o -name '.prisma' \) -exec chmod -R u+w,g+w {} +

# ── cli-builder: install base Python dependencies (slim) ─────────────────────
# Ships only base deps (~150-230 MB). Optional detector/source groups install on
# demand at runtime (CLASSIFYRE_CLI_AUTO_INSTALL_OPTIONAL_DEPS=1), cached via the
# uv cache. Concurrent/interrupted runtime syncs are made safe by the file lock +
# cross-process group accumulation + self-heal in src/utils/uv_sync.py, and the
# parent process warms the run's groups before spawning the detector worker pool.
# torch is CPU-only on Linux (pyproject [tool.uv.sources]) so runtime torch
# installs pull ~0.5 GB instead of the ~6 GB NVIDIA CUDA stack.
FROM python:3.12.16-slim-trixie AS cli-builder
COPY --from=uv-bin /uv /uvx /usr/local/bin/
WORKDIR /app
COPY apps/cli /app/apps/cli
COPY packages/schemas /app/packages/schemas
WORKDIR /app/apps/cli
ENV UV_LINK_MODE=copy \
    UV_PYTHON_PREFERENCE=only-system
# file-processing (DuckDB, pyarrow) and lineage (SQLGlot) are baked in rather
# than installed on first use: a SQL query job (docs/prd/DQ-data-query.md) is
# someone waiting in the browser, and the first query of a fresh volume used to
# spend most of its time installing them. The DuckDB extensions those queries
# and the table readers use are downloaded here too, into a read-only directory
# the CLI loads from before it tries the shared extension cache or INSTALL.
# ODBC is in the same list: pyodbc (group `odbc`) and DuckDB's ODBC scanner, which
# is in the core repository (`INSTALL odbc_scanner`). It used to come from
# `core_nightly`, which only holds the current nightly's version: that 403'd the
# release build the day DuckDB moved on (v2.0.1).
# Which extensions, and the reviewed hash of each community one, are in
# apps/cli/duckdb-extensions.lock.json; another hash stops the build.
# The clients of every source a query can read (src/query/connectors/__init__.py,
# _SOURCE_GROUPS) are baked in for the same reason, and so that the query worker
# runs with installing turned off on a read-only root filesystem: a query never
# re-syncs the environment other queries are running from. Checked by
# apps/cli/tests/test_query_manifest.py.
# Byte-compiled here, since every job is a fresh pod that would otherwise compile
# each module it imports on every start: about a second of a query job's start
# (measured 2026-11-15: 1.1-1.5 s of imports cold, 0.4 s compiled).
# The baked groups are recorded where src/utils/uv_sync.py keeps the groups it
# installed: a later on-demand sync passes every recorded group, so it cannot
# uninstall one of these from under a running job.
ARG CLI_BAKED_GROUPS="file-processing lineage odbc postgresql mysql databricks iceberg-rest s3-compatible-storage azure-blob-storage google-cloud-storage neo4j mongodb snowflake bigquery redshift"
RUN uv venv --python /usr/local/bin/python3 .venv \
    && UV_COMPILE_BYTECODE=1 uv sync --frozen --no-dev $(printf -- '--group %s ' ${CLI_BAKED_GROUPS}) \
    && printf '%s\n' ${CLI_BAKED_GROUPS} | .venv/bin/python -c "import json, sys; json.dump(sorted(sys.stdin.read().split()), open('.venv/.classifyre-uv-sync-groups.json', 'w'))" \
    && .venv/bin/python -m compileall -q -j 0 src /app/packages/schemas \
    && .venv/bin/python scripts/bake_duckdb_extensions.py /opt/duckdb-extensions \
    && chmod -R a-w,a+rX /opt/duckdb-extensions \
    && chmod -R a-w,g=rX /app \
    && chmod -R u+w,g+w /app/apps/cli/.venv

# ── node-runtime: what the web and API images run on ──────────────────────────
# Wolfi, a small glibc distribution that publishes a fix for a vulnerability
# within days, with the Node.js of the official image: the same binary the native
# addons are built for in api-builder, and a tag Dependabot keeps current. Debian
# leaves most findings in its system packages open.
# Wolfi has no versions of its own to pin, so the digest is; SECURITY_REFRESH, the
# build date (build-image.yml), gets the fixes published since.
FROM node:24.24.0-trixie-slim AS node-bin
FROM cgr.dev/chainguard/wolfi-base:latest@sha256:0832f44406b8c9adac5783a829e2cae1daa7a7f32f56e61135f13151995385fc AS node-runtime
ARG SECURITY_REFRESH=0
# Node needs the C++ runtime. Prisma's migration engine is linked against
# OpenSSL 3, and asks the `openssl` command which one is there.
RUN apk upgrade --no-cache \
    && apk add --no-cache libstdc++ libgcc openssl-3.6 libssl3 \
    && addgroup -g 10001 classifyre \
    && adduser -D -H -u 10001 -G classifyre classifyre
COPY --from=node-bin /usr/local/bin/node /usr/local/bin/node
RUN node --version

# ── web-final: standalone Next.js server ──────────────────────────────────────
FROM node-runtime AS web-final
# Match uid 10001 from helm podSecurityContext so the container runs non-root.
# Pre-create .next/cache so Next.js image optimisation works even when
# readOnlyRootFilesystem is later enabled (pair with an emptyDir volume mount).
# Group 0 gets the owner's rights, for OpenShift's own user IDs (see api-final).
RUN install -d -o 10001 -g 0 -m 555 /app /app/apps /app/apps/web /app/apps/web/public \
        /app/apps/web/.next/static \
    && install -d -o 10001 -g 0 -m 775 /app/apps/web/.next /app/apps/web/.next/cache
COPY --from=web-builder --chown=10001:0 /repo/apps/web/.next/standalone /app
COPY --from=web-builder --chown=10001:0 /repo/apps/web/.next/static /app/apps/web/.next/static
COPY --from=web-builder --chown=10001:0 /repo/apps/web/public /app/apps/web/public
EXPOSE 3000
# Exceed standard 60 s Ingress / ALB / OpenShift router idle timeouts and
# kubectl port-forward keep-alive windows (Node's 5 s default races with
# pooled clients and causes intermittent 502s / socket hang ups).
ENV NODE_ENV=production \
    HOSTNAME=0.0.0.0 \
    KEEP_ALIVE_TIMEOUT=65000
USER 10001
CMD ["node", "/app/apps/web/server.js"]

# ── api-final: NestJS API server ──────────────────────────────────────────────
FROM node-runtime AS api-final
# Match uid 10001 from helm podSecurityContext so Prisma engine files are accessible non-root.
# Group 0 gets the owner's rights: OpenShift runs containers as a user ID of its
# own choosing, always in that group, and Prisma refuses to migrate a workspace's
# schema unless it can write to its engines folder. Every folder a COPY fills is
# made here: COPY gives one it makes itself no rights for the group.
RUN ln -s /app/node_modules /node_modules \
    && ln -sfn /app/packages /packages \
    && install -d -o 10001 -g 0 -m 555 /app /app/node_modules /app/packages /app/packages/schemas \
        /app/api /app/api/node_modules /app/api/dist /app/api/prisma
# Bun workspace hoisting places shared packages in /repo/node_modules.
# Copy both levels so Node's module resolution finds everything.
COPY --from=api-builder --chown=10001:0 /repo/node_modules /app/node_modules
COPY --from=api-builder --chown=10001:0 /repo/apps/api/node_modules /app/api/node_modules
COPY --from=api-builder --chown=10001:0 /repo/apps/api/dist /app/api/dist
COPY --from=api-builder --chown=10001:0 /repo/apps/api/package.json /app/api/package.json
COPY --from=api-builder --chown=10001:0 /repo/apps/api/prisma /app/api/prisma
COPY --from=api-builder --chown=10001:0 /repo/apps/api/prisma.config.ts /app/api/prisma.config.ts
COPY --from=api-builder --chown=10001:0 /repo/packages/schemas /app/packages/schemas
WORKDIR /app/api
USER 10001
EXPOSE 8000
ENV NODE_ENV=production \
    PORT=8000
CMD ["node", "dist/src/main.js"]

# ── cli-final: Python CLI ─────────────────────────────────────────────────────
# Ubuntu LTS: LibreOffice, Git, OpenSSH and the ODBC drivers come from its
# archive, where Debian 13 leaves critical findings in them open. The Python is
# the one the virtualenv was built with, copied from the official image: Ubuntu's
# glibc is newer than Debian 13's, so everything built there runs here.
FROM python:3.12.16-slim-trixie AS python-bin
# Drop pip and ensurepip's bundled wheel: uv handles every package install.
RUN rm -rf /usr/local/lib/python3.12/site-packages/pip* \
           /usr/local/lib/python3.12/ensurepip \
           /usr/local/bin/pip*

FROM ubuntu:26.04 AS cli-final
ARG TARGETARCH
ENV PATH=/usr/local/bin:/usr/local/sbin:/usr/sbin:/usr/bin:/sbin:/bin \
    LANG=C.UTF-8
COPY --from=python-bin /usr/local /usr/local
COPY --from=uv-bin /uv /uvx /usr/local/bin/
# Runtime user, created before anything can write into $HOME. Matches uid 10001
# from the helm podSecurityContext so uv sync can modify the venv at runtime.
RUN groupadd -g 10001 classifyre \
    && useradd -u 10001 -g 10001 -r -m -d /home/classifyre classifyre
# HOME must be a directory uid 10001 owns. LibreOffice, fontconfig and tldextract
# all resolve a cache/profile dir from it. It must NOT be /tmp: the root-run
# `soffice --version` gate below creates $HOME/.cache as root:root 0700, and uid
# 10001 then cannot create anything under it — which made tldextract refetch the
# Public Suffix List over HTTP on every start ("Permission denied:
# /tmp/.cache/python-tldextract") and disabled fontconfig caching entirely.
ENV UV_LINK_MODE=copy \
    UV_CACHE_DIR=/cache/uv \
    CLASSIFYRE_CLI_AUTO_INSTALL_OPTIONAL_DEPS=1 \
    CLASSIFYRE_DUCKDB_BAKED_EXTENSION_DIR=/opt/duckdb-extensions \
    PATH="/app/apps/cli/.venv/bin:${PATH}" \
    HOME=/home/classifyre
# System dependencies that cannot come from uv:
#   libgl1 + libglib2.0-0t64 — opencv-python (via rapidocr-onnxruntime, docling OCR)
#   libreoffice-*-nogui    — legacy Office extraction (.doc/.xls/.ppt), which
#     src/utils/legacy_office.py shells out to as `soffice --headless
#     --convert-to docx|xlsx|pptx`. The -nogui variants are the headless build
#     (no GTK/X11/Java): +397 MB measured, against roughly double for the full
#     desktop suite. -core carries the conversion engine; writer/calc/impress
#     carry the .doc / .xls / .ppt import filters respectively — dropping any
#     one of them turns that format back into a silent "no content" asset.
#   unixodbc + odbc-postgresql — the ODBC source (a scan through pyodbc, SQL
#     through DuckDB's odbc_scanner) needs the driver manager and a driver for
#     the database it reaches. PostgreSQL's is here because it is free, small,
#     and what the smoke test signs in with; every other vendor's driver is the
#     operator's to add (docs/sources/odbc).
#   git + openssh-client — the Git source, which talks the wire protocol through
#     the git binary rather than any provider REST API. openssh-client is what
#     makes an ssh:// remote and a deploy key work; without it only http(s)
#     remotes can be scanned. Each scan clones into its own temporary directory
#     under the container's writable layer and deletes it when the run ends, so
#     nothing is shared between jobs and the pod carries no clone cache.
#     Deliberately unpinned: no dependency bot tracks apt packages, so these
#     refresh to the current Ubuntu security build on every image rebuild.
#   libssl … zlib1g — what the copied Python's own modules are linked against.
# SECURITY_REFRESH is set to the build date (build-image.yml): without it the
# layer cache would keep packages from before the latest fixes.
# Ubuntu's own coreutils (one file under 116 names) would fill each layer that
# updates it with 116 copies: GNU's take its place, which our scripts are made for.
# `pebble`, a service manager in Ubuntu's image that nothing here starts, is a Go
# binary with open high findings.
ARG SECURITY_REFRESH=0
RUN set -eux; \
    export DEBIAN_FRONTEND=noninteractive; \
    apt-get update; \
    apt-get install -y --no-install-recommends --allow-remove-essential coreutils-from-gnu coreutils-from-uutils-; \
    apt-get purge -y rust-coreutils; \
    rm -f /usr/bin/pebble; \
    apt-get upgrade -y --no-install-recommends; \
    apt-get install -y --no-install-recommends \
        ca-certificates tzdata netbase media-types \
        libssl3t64 libffi8 libsqlite3-0 libbz2-1.0 liblzma5 libreadline8t64 \
        libncursesw6 libtinfo6 libuuid1 libgdbm6t64 libdb5.3t64 libcrypt1 zlib1g \
        libstdc++6 libgcc-s1 \
        libgl1 libglib2.0-0t64 \
        git openssh-client \
        unixodbc odbc-postgresql \
        libreoffice-core-nogui libreoffice-writer-nogui \
        libreoffice-calc-nogui libreoffice-impress-nogui \
        fonts-dejavu-core; \
    rm -rf /var/lib/apt/lists/*; \
    ldconfig; \
    # A module of the copied Python that misses its library fails here.
    python3 -c "import ssl, sqlite3, bz2, lzma, zlib, ctypes, readline, curses, uuid, dbm.gnu, dbm.ndbm, hashlib; print(ssl.OPENSSL_VERSION)"; \
    # Throwaway HOME for the gate so this root-run check cannot leave
    # root-owned cache directories behind in the real one.
    HOME=/tmp/soffice-build-check soffice --version; \
    rm -rf /tmp/soffice-build-check; \
    git --version; \
    ssh -V
# Group 0 gets the owner's rights, for OpenShift's own user IDs (see api-final):
# without them a scan cannot install what its detectors need.
RUN install -d -o 10001 -g 0 -m 555 /app /app/apps /app/apps/cli /app/apps/cli/src \
        /app/packages /app/packages/schemas /app/packages/schemas/node_modules \
    && install -d -o 10001 -g 0 -m 775 /app/apps/cli/.venv \
    && chown -R 10001:0 /home/classifyre \
    && chmod -R g=u /home/classifyre
COPY --from=cli-builder /opt/duckdb-extensions /opt/duckdb-extensions
COPY --from=cli-builder --chown=10001:0 /app/apps/cli/.venv /app/apps/cli/.venv
COPY --from=cli-builder --chown=10001:0 /app/apps/cli/src /app/apps/cli/src
COPY --from=cli-builder --chown=10001:0 /app/apps/cli/pyproject.toml /app/apps/cli/uv.lock /app/apps/cli/README.md /app/apps/cli/
COPY --from=cli-builder --chown=10001:0 /app/packages/schemas /app/packages/schemas
COPY --from=api-builder --chown=10001:0 /repo/packages/schemas/node_modules /app/packages/schemas/node_modules
WORKDIR /app/apps/cli
USER 10001
# pyodbc (group `odbc`, installed in cli-builder) loads libodbc.so.2 from the
# unixodbc package above; fail the build if the two ever drift apart.
RUN ["/app/apps/cli/.venv/bin/python", "-B", "-c", "import pyodbc; print(pyodbc.drivers())"]
ENTRYPOINT ["/app/apps/cli/.venv/bin/python", "-m", "src.main"]
