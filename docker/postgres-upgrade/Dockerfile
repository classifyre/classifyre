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

# ── libxml2 with the fix for CVE-2026-6653 ────────────────────────────────────
# A use after free in the DTD parser that Debian 13 leaves open ("minor issue"),
# while LibreOffice and PostgreSQL read XML of strangers with it. This is
# Debian's own source package plus Ubuntu's patch for the same libxml2 version,
# and just Debian's once that has the fix: then remove this stage, together with
# the statement in .vex/openvex.json. The same text in every Dockerfile that has
# it (scripts/check-libxml2.sh), so a build of several compiles it once.
FROM debian:trixie-slim AS libxml2
ARG SECURITY_REFRESH=0
ADD --checksum=sha256:f0f8de7efd6370a8fe39a5c88e9a2ee9350ee2882ccc8aaf8ae8f30fbde34ff4 \
    https://launchpad.net/ubuntu/+archive/primary/+sourcefiles/libxml2/2.9.14+dfsg-1.3ubuntu3.8/libxml2_2.9.14+dfsg-1.3ubuntu3.8.debian.tar.xz \
    /src/ubuntu.tar.xz
RUN set -eux; \
    export DEBIAN_FRONTEND=noninteractive DEB_BUILD_PROFILES="nopython nocheck" DEB_BUILD_OPTIONS=nocheck; \
    sed 's/^Types: deb$/Types: deb-src/' /etc/apt/sources.list.d/debian.sources \
      > /etc/apt/sources.list.d/source.sources; \
    apt-get update; \
    apt-get install -y --no-install-recommends build-essential dpkg-dev fakeroot; \
    apt-get build-dep -y --no-install-recommends --arch-only libxml2; \
    cd /src; \
    apt-get source libxml2; \
    cd libxml2-*/; \
    if ! grep -q CVE-2026-6653 debian/changelog; then \
      tar -xJf ../ubuntu.tar.xz -O debian/patches/CVE-2026-6653.patch > debian/patches/CVE-2026-6653.patch; \
      patch -p1 --fuzz=0 < debian/patches/CVE-2026-6653.patch; \
      echo CVE-2026-6653.patch >> debian/patches/series; \
      version="$(dpkg-parsechangelog -S Version)+classifyre1"; \
      { printf 'libxml2 (%s) trixie; urgency=high\n\n  * CVE-2026-6653: use after free in xmlParseInternalSubset (patch of Ubuntu).\n\n -- Classifyre Team <contact@classifyre.com>  %s\n\n' "${version}" "$(date -R)"; \
        cat debian/changelog; } > /src/changelog; \
      mv /src/changelog debian/changelog; \
      sed -i 's/^Maintainer: \(.*\)/Maintainer: Classifyre Team <contact@classifyre.com>\nXSBC-Original-Maintainer: \1/' debian/control; \
    fi; \
    dpkg-buildpackage --no-sign --build=any; \
    mkdir /deb; \
    mv ../libxml2_*.deb /deb/libxml2.deb

FROM postgres:19.0-trixie
ARG SECURITY_REFRESH=0
RUN --mount=type=bind,from=libxml2,source=/deb,target=/deb set -eux; \
    export DEBIAN_FRONTEND=noninteractive; \
    apt-get update; \
    apt-get upgrade -y --no-install-recommends; \
    dpkg -i /deb/libxml2.deb; \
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
