# syntax=docker/dockerfile:1.7
#
# Classifyre PostgreSQL major-upgrade image (`classifyre/postgres-upgrade`).
#
# Pulled only when an operator opts into an automated PostgreSQL major upgrade
# (`postgres.embedded.majorUpgrade.enabled: true` in Helm, or all-in-one
# `upgrade` across a PG_MAJOR boundary). Holds both PostgreSQL 18 and 19 with
# their matching official pgvector binaries so `pg_upgrade` can convert
# existing clusters safely without touching the old data directory.
FROM postgres:18.7-trixie AS pg18
FROM pgvector/pgvector:1.0.0-pg18-trixie AS pgvector18
FROM pgvector/pgvector:1.0.0-pg19-trixie AS pgvector19

FROM postgres:19.0-trixie
ARG SECURITY_REFRESH=0
RUN set -eux; \
    export DEBIAN_FRONTEND=noninteractive; \
    apt-get update; \
    apt-get upgrade -y --no-install-recommends; \
    rm -rf /var/lib/apt/lists/* /usr/local/bin/gosu

# PostgreSQL 18 binaries + shared files alongside PostgreSQL 19.
COPY --from=pg18 /usr/lib/postgresql/18 /usr/lib/postgresql/18
COPY --from=pg18 /usr/share/postgresql/18 /usr/share/postgresql/18

# Matching pgvector binaries & extension SQL for both majors.
COPY --from=pgvector18 /usr/lib/postgresql/18/lib/vector.so /usr/lib/postgresql/18/lib/
COPY --from=pgvector18 /usr/share/postgresql/18/extension/vector* /usr/share/postgresql/18/extension/
COPY --from=pgvector19 /usr/lib/postgresql/19/lib/vector.so /usr/lib/postgresql/19/lib/
COPY --from=pgvector19 /usr/share/postgresql/19/extension/vector* /usr/share/postgresql/19/extension/

COPY pg-major-upgrade.sh /usr/local/bin/pg-major-upgrade.sh
RUN chmod 0755 /usr/local/bin/pg-major-upgrade.sh

USER postgres
ENTRYPOINT ["pg-major-upgrade.sh"]
