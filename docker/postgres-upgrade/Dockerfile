# syntax=docker/dockerfile:1.7
#
# Classifyre PostgreSQL major-upgrade image (`classifyre/postgres-upgrade`).
#
# Pulled only when an operator opts into an automated PostgreSQL major upgrade
# (`postgres.embedded.majorUpgrade.enabled: true` in Helm, or all-in-one
# `upgrade` across a PG_MAJOR boundary). Holds both PostgreSQL 18 and 19 with
# their matching official pgvector binaries so `pg_upgrade` can convert
# existing clusters safely without touching the old data directory.
#
# Made like the database image (docker/postgres/Dockerfile), on the same Ubuntu:
# both have to sort text alike.
FROM postgres:18.7-trixie AS pg18
RUN echo "${PG_VERSION%%-*}" > /pg-version
FROM postgres:19.0-trixie AS pg19
RUN echo "${PG_VERSION%%-*}" > /pg-version
FROM pgvector/pgvector:1.0.0-pg18-trixie AS pgvector18
FROM pgvector/pgvector:1.0.0-pg19-trixie AS pgvector19

FROM ubuntu:26.04
ENV PG_MAJOR=19 \
    LANG=en_US.utf8 \
    PATH=/usr/local/sbin:/usr/local/bin:/usr/sbin:/usr/bin:/sbin:/bin:/usr/lib/postgresql/19/bin \
    PGDATA=/var/lib/postgresql/19/docker
RUN set -eux; \
    groupadd -r postgres --gid=999; \
    useradd -r -g postgres --uid=999 --home-dir=/var/lib/postgresql --shell=/bin/bash postgres; \
    install --directory --owner postgres --group postgres --mode 1777 /var/lib/postgresql; \
    install --directory --owner postgres --group postgres --mode 3777 /run/postgresql; \
    mkdir -p /usr/local/lib/tmpfiles.d; \
    printf '%s\n' 'd /var/lib/postgresql 1777 postgres postgres' 'd /run/postgresql 3777 postgres postgres' \
      > /usr/local/lib/tmpfiles.d/postgresql-common.conf
# Ubuntu's own coreutils (one file under 116 names) would fill each layer that
# updates it with 116 copies: GNU's take its place, which our scripts are made for.
# `pebble`, a service manager in Ubuntu's image that nothing here starts, is a Go
# binary with open high findings.
ARG SECURITY_REFRESH=0
COPY --from=pg19 /usr/local/share/keyrings/postgres.gpg.asc /usr/local/share/keyrings/postgres.gpg.asc
RUN --mount=type=bind,from=pg18,source=/pg-version,target=/pg18-version \
    --mount=type=bind,from=pg19,source=/pg-version,target=/pg19-version set -eux; \
    export DEBIAN_FRONTEND=noninteractive; \
    apt-get update; \
    apt-get install -y --no-install-recommends --allow-remove-essential coreutils-from-gnu coreutils-from-uutils-; \
    apt-get purge -y rust-coreutils; \
    rm -f /usr/bin/pebble; \
    apt-get upgrade -y --no-install-recommends; \
    apt-get install -y --no-install-recommends ca-certificates locales libnss-wrapper; \
    locale-gen en_US.UTF-8; \
    echo "deb [signed-by=/usr/local/share/keyrings/postgres.gpg.asc] https://apt.postgresql.org/pub/repos/apt resolute-pgdg main 18 19" \
      > /etc/apt/sources.list.d/pgdg.list; \
    apt-get update; \
    apt-get install -y --no-install-recommends postgresql-common; \
    sed -ri 's/#(create_main_cluster) .*$/\1 = false/' /etc/postgresql-common/createcluster.conf; \
    apt-get install -y --no-install-recommends \
      "postgresql-18=$(cat /pg18-version)-*" "postgresql-18-jit=$(cat /pg18-version)-*" \
      "postgresql-19=$(cat /pg19-version)-*" "postgresql-19-jit=$(cat /pg19-version)-*"; \
    # The packages close these again, to all but `postgres`; OpenShift's user IDs
    # need them open.
    chmod 1777 /var/lib/postgresql; \
    chmod 3777 /run/postgresql; \
    rm -rf /var/lib/apt/lists/*; \
    # The upgraded database gets its settings from this file. As in the official
    # image: without it, PostgreSQL listens inside its own container only.
    for sample in /usr/share/postgresql/*/postgresql.conf.sample; do \
      sed -ri "s!^#?(listen_addresses)\s*=\s*\S+.*!\1 = '*'!" "$sample"; \
      grep -F "listen_addresses = '*'" "$sample"; \
    done

# Matching pgvector binaries & extension SQL for both majors.
COPY --from=pgvector18 /usr/lib/postgresql/18/lib/vector.so /usr/lib/postgresql/18/lib/
COPY --from=pgvector18 /usr/share/postgresql/18/extension/vector* /usr/share/postgresql/18/extension/
COPY --from=pgvector19 /usr/lib/postgresql/19/lib/vector.so /usr/lib/postgresql/19/lib/
COPY --from=pgvector19 /usr/share/postgresql/19/extension/vector* /usr/share/postgresql/19/extension/

COPY pg-major-upgrade.sh /usr/local/bin/pg-major-upgrade.sh
RUN chmod 0755 /usr/local/bin/pg-major-upgrade.sh

VOLUME /var/lib/postgresql
USER postgres
ENTRYPOINT ["pg-major-upgrade.sh"]
