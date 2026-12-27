# Database image, major upgrades and image security

Status: **implemented** (2026-12-24 in 1.1.0, finished 2026-12-25)

What the second pass changed or found, where it differs from the text below:

- The chart upgrade test runs on a k3d cluster inside the CI runner
  (`scripts/chart-upgrade-smoke.sh`), not in the preview namespace: a preview is
  left out when the VPS is full, and with it went the test.
- Major upgrades survive a kill at any moment
  (`docker/postgres-upgrade/test/cases.sh`, 32 cases, run on every image build).
- Phase 3, item 2, measured with 400 approved terms among 60,000 vectors: on 0.8.7
  with its default (off) `nearestConcepts` took 3 ms but found 0.4 of 5 terms, and
  the best-passage query found nothing. With `relaxed_order` it is about 20 ms on
  0.8.7 and 25 ms on 1.0.0, with all rows. The best-passage query now ranks the
  asset's own passages without the index (about 5 ms, exact).
- CloudNativePG 18 to 19 tested with operator 1.31 and two instances: about two and
  a half minutes, data and vector index intact.
- Caddy is compiled in the all-in-one image (`docker/caddy`): its release still
  had 16 fixable high findings from Go.
- The criticals Debian 13 leaves open are gone since 1.2.3 (2026-12-27): the cli,
  all-in-one and both database images are on Ubuntu 26.04 LTS, web and API on
  Wolfi, with the same Python, Node.js and PostgreSQL versions. Trivy, and so
  Artifact Hub, reports a CVE without a Debian fix for every version of the
  package, also for a patched one, and Artifact Hub does not read our OpenVEX.
  glibc 2.41 and 2.43 sort alike (same `iso14651_t1_common`; every code point and
  270,000 strings compared), so indexes stay valid; the database image's
  entrypoint notes the new version (`accept_same_sorting`), because PostgreSQL
  otherwise refuses `CREATE DATABASE`, and with it every new tenant.

## Goal

1. Get rid of most fixable findings in the Artifact Hub security report.
2. Ship one small, stable PostgreSQL + pgvector image that Dependabot keeps current.
3. Give customers a safe path to a new PostgreSQL major version, with their data.
4. Hear about new major versions instead of ignoring them silently.
5. Use `uv` everywhere and drop `pip` from the CLI image.

## Short answers

**Does a new PostgreSQL major wipe the disk?** No. The new version cannot read
the old version's files and refuses to start. The data stays, but the app is
down until it is converted. PostgreSQL ships a tool for that, `pg_upgrade`.

**How would customers update?** Automatically, once phase 4 is built. Until then
we stay on PostgreSQL 18, which is supported until 2030-11-14, so nobody is
stuck.

**Do our smoke tests already prove a major is safe?** Partly. They prove that a
*new* install works. Only the all-in-one image is also tested on an *existing*
database, and that test holds one small table and no embeddings. The Helm chart
is never tested on a database from an older release. Phase 1 closes this gap.

## What we found

### The report (v1.0.1, 433 fixable findings)

Artifact Hub scans the images listed under `artifacthub.io/images` in
`helm/classifyre/Chart.yaml`. It does not read our SBOM.

| Image | Fixable | Cause | Fixed in |
|---|---|---|---|
| `pgvector/pgvector:0.8.7-pg18-trixie` | 274 | 208 Debian packages, 66 in `gosu` | Phase 2 |
| `postgres:18.7-alpine` | 79 | 66 in `gosu`, 13 Alpine packages | Phase 2 |
| `classifyre/api` | 64 | npm packages pulled in by other packages | Phase 5 |
| `keycloak:26.8.3` | 8 | 7 OS packages, 1 Java library | 26.8.4-1 is in v1.0.2; not scanned yet |
| `classifyre/cli` | 8 | 6 in `pip`, 2 in the `uv` binaries | Phase 6 |
| `classifyre/web` | 0 | | |

### Two different pgvector versions are shipped today

- **Helm chart:** 0.8.7.
- **All-in-one image:** **1.0.0**, in every release checked (0.10.12, 0.10.13,
  1.0.0, 1.0.1). `docker/Dockerfile` installs `postgresql-18-pgvector` without a
  version, and the PostgreSQL apt repository moved on to 1.0.0.

So Dependabot ignored this major while one of our two products took it unnoticed.
Nothing is known to be broken, but nobody decided it either.

### Tests run for this plan (throwaway containers, 2026-12-23)

| Test | Result |
|---|---|
| Data from pgvector 0.8.7 opened with 1.0.0 | Works. Same search result before and after `ALTER EXTENSION vector UPDATE`; writes work |
| PostgreSQL 18 data opened with the stock 19 image | Refuses to start and says to use `pg_upgrade`. Data untouched |
| `pg_upgrade --link` 18 → 19: 200,000 vectors with an HNSW index, 80 MB | 5 seconds. All rows there, same search result, no index rebuild |

These were small databases with one user and default settings. They show that the
approach works, not how long a large customer database takes.

## Decisions needed

| # | Question | Recommendation |
|---|---|---|
| 1 | Which pgvector version? | **1.0.0 in both products.** The all-in-one already runs it; going back would be the riskier move |
| 2 | How is the image tagged? | **With the Classifyre version**, like our other images. Signing and SBOMs then work the same way. Cost: the embedded database restarts on every Helm upgrade, not only when its image changes |
| 3 | Same image for the SQL catalog sidecar? | **Yes.** One image less to maintain. Cost: unpacked it is about 480 MB instead of 316 MB for Alpine |
| 4 | Move to PostgreSQL 19 now? | **No.** 19.0 is from 2026-11-19. Build and test the upgrade path first, then move at 19.2 or later |

## Phase 1: test upgrades with real data

First, because every later phase relies on it.

1. **Chart upgrade test in CI**, in the existing preview namespace:
   1. install the latest *released* chart;
   2. seed it with `scripts/smoke/seed.sh`, run a scan, create embeddings;
   3. `helm upgrade` to the chart and images of the branch;
   4. run the smoke tests tagged `@after-restart`.
2. **More data in the all-in-one upgrade test**
   (`docker/scripts/upgrade-smoke.sh`): a workspace, a scan and embeddings
   instead of one table.
3. **A semantic search step** in `apps/e2e/tests/smoke.spec.ts`: the same question
   finds the same asset before and after the upgrade.

**Done when** both tests run on every push to `develop`, and an image with a
deliberately broken database makes them fail.

## Phase 2: our own database image

### The image

`docker/postgres/Dockerfile`, published as `classifyre/postgres`. Nothing is
compiled; the extension is copied from the pgvector project's own image:

```dockerfile
# Both tags are literal so Dependabot can bump them.
FROM pgvector/pgvector:1.0.0-pg18-trixie AS pgvector

FROM postgres:18.7-trixie
ARG SECURITY_REFRESH=0
RUN set -eux; apt-get update; apt-get upgrade -y --no-install-recommends; \
    rm -rf /var/lib/apt/lists/* /usr/local/bin/gosu
COPY --from=pgvector /usr/lib/postgresql/18/lib/vector.so /usr/lib/postgresql/18/lib/
COPY --from=pgvector /usr/share/postgresql/18/extension/ /usr/share/postgresql/18/extension/
USER postgres
```

- **Light:** the official image plus about 3 MB.
- **Stable:** official binaries only. Entrypoint, user id 999 and data folder stay
  the same, so existing volumes keep working.
- **No `gosu`:** the entrypoint needs it only when started as root. The chart
  already runs as user 999.

### Who keeps it current

| What | Who |
|---|---|
| PostgreSQL 18.x and pgvector | Dependabot, from the two `FROM` lines, one grouped PR |
| Debian fixes | Every CI and release build, through `SECURITY_REFRESH`, as in our other images |
| Fixes between releases | The nightly scan reports them; a patch release ships them |

A separate weekly rebuild is not needed: customers only get a new image with a
release, and every release rebuilds.

### Work

1. Add the Dockerfile, and `/docker/postgres` to the Docker entry in
   `.github/dependabot.yml`.
2. Build it in `ci.yml` (amd64 and arm64) and `release.yml`; add it to signing,
   SBOMs, the release gate and `image-scan.yml`.
3. Helm: use it for `postgres.embedded.image` and `sqlGateway.catalog.image`;
   update `Chart.yaml`, `set-release-version.mjs`, the snapshots and the docs.
4. Catalog sidecar: change its user from 70 (Alpine) to 999 (Debian). Its data is
   temporary, so nothing is migrated.
5. All-in-one: copy pgvector from the same `FROM` line instead of the unpinned apt
   package. Add a check that both products have the same version, like
   `scripts/check-keycloak-version.sh`.
6. Test: embedded install, OpenShift with its random user ids, arm64, and the
   phase 1 upgrade tests.

**Customers who set `postgres.embedded.image` themselves** keep their image. The
release notes name the new default.

**Done when** both upgrade tests are green and the scan shows no fixable critical
or high finding in the database image.

## Phase 3: finish the move to pgvector 1.0

1. **Update the extension in existing databases.** Nothing runs
   `ALTER EXTENSION vector UPDATE` today. Do it on API start, for the control
   database and each tenant database, next to the `CREATE EXTENSION` in
   `apps/api/src/tenant-databases.ts`. If our user may not do it (external
   databases), log the exact command for the administrator and go on.
2. **Set the scan mode explicitly.** Version 1.0 turns `hnsw.iterative_scan` on by
   default. Our own notes in `embedding.service.ts` describe how this can make a
   filtered search read almost the whole index (107 seconds in one measurement).
   Three queries depend on the default:
   - `nearestConcepts` in `semantic-suggestions.service.ts`;
   - the best-passage query in the same file;
   - the similar-terms query in `glossary.service.ts`.

   Measure them on a large workspace with 0.8.7 and 1.0.0 first. **All-in-one
   installs already run with the new default**, so do this early.
3. Keep accepting pgvector 0.8 for external databases.

**Done when** an upgraded install reports 1.0.0 in every database and the three
queries are no slower than on 0.8.7.

## Phase 4: PostgreSQL major upgrades for customers

| Database | Who upgrades it |
|---|---|
| Embedded in Helm | We do, with the job below |
| All-in-one | We do, inside the `upgrade` command |
| CloudNativePG | The operator, when `imageName` changes. To be tested and documented |
| External (RDS, Cloud SQL, own server) | The customer or their provider. We document supported versions |

### Embedded in Helm

A second image, `classifyre/postgres-upgrade`, holds both majors. It is pulled only
for an upgrade, so the normal image stays small. An init container then:

1. compares `PG_VERSION` on the volume with the new major; equal means nothing to do;
2. runs `pg_upgrade --check`, which changes nothing;
3. checks free space, and stops with a clear message if there is too little;
4. converts into a new folder and **keeps the old one**;
5. carries over the access rules (`pg_hba.conf`), starts, and refreshes statistics.

It runs only with `postgres.embedded.majorUpgrade.enabled: true`. Without it, the
pod stops with a message naming that setting and the backup command.

- **Copy (default):** needs free space the size of the database. Going back means
  using the old folder with the old version.
- **Link (option):** needs almost no extra space and takes seconds. Once the new
  version has started, only a backup brings the old state back.

The old folder is deleted by a separate, documented command, never automatically.

### All-in-one

`docker/rootfs/opt/classifyre/upgrade.py` already detects another major and
refuses. Replace the refusal with the same steps. One difference: its volume is
mounted on the data folder itself, so the new database has to be built inside that
volume and swapped in. Its existing `--backup` and automatic way back stay.

### Tests

- 18 → 19 with the phase 1 data, for Helm and all-in-one, copy and link.
- Too little disk space, and a kill halfway: the old database must still start.
- A database of realistic size, to publish expected downtime.

**Done when** a customer can go from 18 to 19 with one documented command, and
every failed upgrade ends with the old database running.

## Phase 5: Dependabot, npm and scanning

1. **pgvector majors:** remove the ignore rule. After phases 1 and 2, CI can judge
   them.
2. **Keep ignoring** majors of PostgreSQL, Keycloak, Node, Java and Python: each
   needs its own migration. But add a monthly workflow that opens one issue when a
   new major is out, with its release date and the end of support of ours.
3. **npm packages of packages:** Dependabot does not touch them, and GitHub shows no
   npm alerts for this repository. Add a weekly workflow like `python-deps.yml`
   that refreshes `bun.lock` with the pinned bun version and opens a PR. Use
   `overrides` where a parent package holds back a fix.
4. **Nightly scan:** add the database and Keycloak images, and list fixable *high*
   findings in the tracking issue, not only critical ones.

**Done when** the API image has no fixable high finding and a new major creates an
issue by itself.

## Phase 6: uv instead of pip

`uv` stays in the image: custom sources install their declared packages with
`uv pip install`, and optional detectors use `uv sync`.

1. `apps/cli/src/detectors/pii/detector.py` still runs `python -m pip` for
   `spacy_model_url`. Use the same `uv pip install --python …` call as
   `apps/cli/src/notebook/packages.py`, and add a test with a model URL.
2. Remove `pip` from the final CLI image and the all-in-one image.
3. Update `uv` once a release contains the fixed `rsa` library.

**Done when** a scan with a custom model URL works in an image without `pip`.

## Order

| Step | Phase | Size | Needs |
|---|---|---|---|
| 1 | Phase 3, item 2: measure and pin the three queries | S | – |
| 2 | Phase 1: upgrade tests | M | – |
| 3 | Phase 2: database image | M | 1 |
| 4 | Phase 3: the rest | S | 2 |
| 5 | Phases 5 and 6 | S each | – |
| 6 | Phase 4: major upgrades | L | 1, 2 |

Steps 1 to 5 fit in small patch or minor releases. Step 6 is a feature of its own
and needs its own minor release.

## Risks

| Risk | Answer |
|---|---|
| A customer's data is damaged by an upgrade | Check first, keep the old folder, test failures on purpose, ask for a backup in the docs |
| The database restarts on every Helm upgrade | Accepted for the embedded database, which our docs call "not for production". Otherwise give it its own version (decision 2) |
| OpenShift runs the image with a random user id | Covered by the OpenShift smoke test before the switch |
| The grade is still not A | Expected. Findings without a fix count too. The two criticals (`openssh-client`, `libxml2`) are gone since 1.2.3, see the top |

## Not in this plan

- Moving to PostgreSQL 19 itself.
- Splitting LibreOffice and Git over SSH out of the CLI image. It changes what the
  default image can scan.
