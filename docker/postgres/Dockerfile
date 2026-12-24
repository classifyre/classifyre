# syntax=docker/dockerfile:1.7
#
# Classifyre PostgreSQL — official PostgreSQL + official pgvector binaries.
#
# Nothing is compiled here: the extension is copied from the pgvector project's
# official image onto the official PostgreSQL image. `gosu` is removed (the
# container starts as non-root `postgres` uid 999, or any OpenShift arbitrary
# UID in group 0 via libnss_wrapper) so its Go stdlib CVEs are never shipped.
#
# Both `FROM` tags are literal so Dependabot keeps them current in one grouped
# PR (.github/dependabot.yml).
FROM pgvector/pgvector:1.0.0-pg18-trixie AS pgvector

FROM postgres:18.7-trixie
# Upgrade from Debian + security repos on every build; SECURITY_REFRESH is set
# to the build date (build-image.yml / release.yml) so the layer cache cannot
# keep stale packages. Removing `gosu` drops ~66 Go CVEs; the official
# entrypoint only invokes gosu when started as uid 0.
ARG SECURITY_REFRESH=0
RUN set -eux; \
    export DEBIAN_FRONTEND=noninteractive; \
    apt-get update; \
    apt-get upgrade -y --no-install-recommends; \
    rm -rf /var/lib/apt/lists/* /usr/local/bin/gosu

COPY --from=pgvector /usr/lib/postgresql/18/lib/vector.so /usr/lib/postgresql/18/lib/
COPY --from=pgvector /usr/share/postgresql/18/extension/vector* /usr/share/postgresql/18/extension/
COPY classifyre-postgres-entrypoint.sh /usr/local/bin/classifyre-postgres-entrypoint.sh
RUN chmod 0755 /usr/local/bin/classifyre-postgres-entrypoint.sh

USER postgres
ENTRYPOINT ["classifyre-postgres-entrypoint.sh"]
CMD ["postgres"]
