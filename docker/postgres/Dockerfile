# syntax=docker/dockerfile:1.7
#
# Classifyre PostgreSQL — official PostgreSQL + official pgvector binaries.
#
# Nothing is compiled here. PostgreSQL is the PostgreSQL project's own package
# (apt.postgresql.org), in the version of the official Docker image and with that
# image's entrypoint; pgvector is copied from its project's image. Both are put on
# Ubuntu LTS instead of Debian 13, which leaves critical findings in its libraries
# open. `gosu` is not in it: the container starts as non-root `postgres` uid 999,
# or any OpenShift arbitrary UID in group 0 via libnss_wrapper.
#
# Text sorting comes from glibc, and the indexes on a volume depend on it. Before
# changing the Ubuntu release, read SAME_SORTING in classifyre-postgres-entrypoint.sh.
#
# Both version tags are literal so Dependabot keeps them current in one grouped
# PR (.github/dependabot.yml).
FROM postgres:18.7-trixie AS official
RUN echo "${PG_VERSION%%-*}" > /pg-version
FROM pgvector/pgvector:1.0.0-pg18-trixie AS pgvector

FROM ubuntu:26.04
ENV PG_MAJOR=18 \
    LANG=en_US.utf8 \
    PATH=/usr/local/sbin:/usr/local/bin:/usr/sbin:/usr/bin:/sbin:/bin:/usr/lib/postgresql/18/bin \
    PGDATA=/var/lib/postgresql/18/docker
# The user, folders and settings of the official image: volumes belong to uid 999.
RUN set -eux; \
    groupadd -r postgres --gid=999; \
    useradd -r -g postgres --uid=999 --home-dir=/var/lib/postgresql --shell=/bin/bash postgres; \
    install --directory --owner postgres --group postgres --mode 1777 /var/lib/postgresql; \
    install --directory --owner postgres --group postgres --mode 3777 /run/postgresql; \
    mkdir -p /usr/local/lib/tmpfiles.d; \
    printf '%s\n' 'd /var/lib/postgresql 1777 postgres postgres' 'd /run/postgresql 3777 postgres postgres' \
      > /usr/local/lib/tmpfiles.d/postgresql-common.conf; \
    mkdir /docker-entrypoint-initdb.d
# SECURITY_REFRESH is set to the build date (build-image.yml) so the layer cache
# cannot keep packages from before the latest fixes.
# Ubuntu's own coreutils (one file under 116 names) would fill each layer that
# updates it with 116 copies: GNU's take its place, which our scripts are made for.
# `pebble`, a service manager in Ubuntu's image that nothing here starts, is a Go
# binary with open high findings.
ARG SECURITY_REFRESH=0
COPY --from=official /usr/local/share/keyrings/postgres.gpg.asc /usr/local/share/keyrings/postgres.gpg.asc
RUN --mount=type=bind,from=official,source=/pg-version,target=/pg-version set -eux; \
    export DEBIAN_FRONTEND=noninteractive; \
    apt-get update; \
    apt-get install -y --no-install-recommends --allow-remove-essential coreutils-from-gnu coreutils-from-uutils-; \
    apt-get purge -y rust-coreutils; \
    rm -f /usr/bin/pebble; \
    apt-get upgrade -y --no-install-recommends; \
    apt-get install -y --no-install-recommends ca-certificates locales less libnss-wrapper xz-utils zstd; \
    locale-gen en_US.UTF-8; \
    echo "deb [signed-by=/usr/local/share/keyrings/postgres.gpg.asc] https://apt.postgresql.org/pub/repos/apt resolute-pgdg main ${PG_MAJOR}" \
      > /etc/apt/sources.list.d/pgdg.list; \
    apt-get update; \
    apt-get install -y --no-install-recommends postgresql-common; \
    sed -ri 's/#(create_main_cluster) .*$/\1 = false/' /etc/postgresql-common/createcluster.conf; \
    apt-get install -y --no-install-recommends \
      "postgresql-${PG_MAJOR}=$(cat /pg-version)-*" "postgresql-${PG_MAJOR}-jit=$(cat /pg-version)-*"; \
    # The packages close these again, to all but `postgres`; OpenShift's user IDs
    # need them open.
    chmod 1777 /var/lib/postgresql; \
    chmod 3777 /run/postgresql; \
    rm -rf /var/lib/apt/lists/*; \
    sed -ri "s!^#?(listen_addresses)\s*=\s*\S+.*!\1 = '*'!" "/usr/share/postgresql/${PG_MAJOR}/postgresql.conf.sample"; \
    grep -F "listen_addresses = '*'" "/usr/share/postgresql/${PG_MAJOR}/postgresql.conf.sample"; \
    postgres --version

COPY --from=official /usr/local/bin/docker-entrypoint.sh /usr/local/bin/docker-ensure-initdb.sh /usr/local/bin/
COPY --from=pgvector /usr/lib/postgresql/18/lib/vector.so /usr/lib/postgresql/18/lib/
COPY --from=pgvector /usr/share/postgresql/18/extension/vector* /usr/share/postgresql/18/extension/
COPY classifyre-postgres-entrypoint.sh /usr/local/bin/classifyre-postgres-entrypoint.sh
RUN chmod 0755 /usr/local/bin/classifyre-postgres-entrypoint.sh \
    && ln -sT docker-ensure-initdb.sh /usr/local/bin/docker-enforce-initdb.sh

VOLUME /var/lib/postgresql
USER postgres
STOPSIGNAL SIGINT
EXPOSE 5432
ENTRYPOINT ["classifyre-postgres-entrypoint.sh"]
CMD ["postgres"]
