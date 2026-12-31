# P0 End-to-End Test Suite (`apps/e2e`)

One durable, resource-conscious Playwright P0 suite that verifies Classifyre's
critical user journeys across **every shipping deployment mode**:

- **All-in-one Docker image** — `smoke-install` ([docker/scripts/smoke.sh](../../docker/scripts/smoke.sh)) and `smoke-upgrade` ([docker/scripts/upgrade-smoke.sh](../../docker/scripts/upgrade-smoke.sh))
- **Kubernetes Helm chart** — `preview` ([.github/workflows/preview.yml](../../.github/workflows/preview.yml)) and `chart-upgrade` ([scripts/chart-upgrade-smoke.sh](../../scripts/chart-upgrade-smoke.sh))
- **OpenShift (MicroShift)** — `openshift` ([.github/workflows/openshift.yml](../../.github/workflows/openshift.yml)) with `networkPolicy.enabled=true` and `restricted-v2`/`restricted-v3` SCC
- **Local Skaffold dev stack** — `./scripts/dev/start.sh --s3` + `bun run web:dev`

## Architecture & Design Rules

CI runners (especially the shared VPS Kubernetes preview node) have tight CPU
and memory budgets. The suite is designed around **reusing state cleanly**:

- **One shared workspace & scan lifecycle** (`tests/smoke.spec.ts`): all P0
  flows share a single workspace (`smoke-<RUN>`), one `LOCAL_FOLDER` scan, one
  `POSTGRESQL` scan, and one workflow storage place rather than multiplying
  workspaces and scan jobs.
- **Modular feature flows** (`tests/flows/`): each critical product pillar lives
  in its own file so adding or updating a P0 check is localized and readable:
  - `helpers/env.ts` — central environment configuration
  - `helpers/api.ts` — cookie-authenticated `Api` client (with automatic 401
    refresh), polling helpers (`waitForScan`, `waitForQuery`, `runWorkflow`,
    `queryCsv`, `resultTable`, `createStoragePlaceResolver`)
  - `tests/flows/core-scan-and-access.ts` — `@before-upgrade`, `@after-restart`,
    anonymous access wall, workspace creation, `LOCAL_FOLDER` scan (secrets +
    vector embeddings), viewer RBAC, public workspace read-only isolation
  - `tests/flows/database-and-joins.ts` — external `POSTGRESQL` scan (`PII`
    findings), cross-source SQL join (PostgreSQL + Local Folder CSV), column
    lineage canvas
  - `tests/flows/query-masking-and-gateway.ts` — SQL query & Excel/CSV exports,
    Excel multi-sheet join, column masking on SQL queries (`data-reader` vs
    admin), per-table data grants, SQL gateway (`psql`)
  - `tests/flows/contracts-and-quality.ts` — whole-table Data Quality rule
    evaluation, Governance UI score/rule checks, ODCS v3.2 Data Contract export
    & import round-trip
  - `tests/flows/workflows-libraries-and-products.ts` — workflow creation,
    **adding a pinned Python library (`humanize==4.11.0`) via UI Settings**
    (`uv pip install`), workflow run + SQL verification, workflow Data Product +
    ODPS v1.1 export, PostgreSQL workflow storage + multi-workflow Data Product,
    owner consent hold & approval, viewer-proposed Data Product + visual builder
    publish + **masking propagation through Data Product** + **Apache Ossie
    Metrics** (key, `SUM(amount)` metric, check, publish, evaluate, UI, Ossie
    export)
  - `tests/flows/optional-dev-flows.ts` — optional local Skaffold flows (Spark
    Connect workflow, Mailpit email notifications)
  - `tests/mcp-tenant.spec.ts` — tenant-level `/mcp/` tokens, per-workspace
    RBAC, audit channel attribution, pause/disable/revocation
- **Strict `data-testid` selector rule:** **NEVER** select elements by visible
  text or translated labels (`getByText`, `getByRole(..., { name: ... })`,
  `hasText`). Always use `data-testid` attributes (or Keycloak's form IDs
  `#username`, `#password`, `#kc-login`). If a UI element lacks a `data-testid`,
  add one to the component in `apps/web` as part of your change.
- **Happy-path P0 focus:** test the critical end-to-end paths (the things that
  must never break in a release). Keep exhaustive negative permutations and edge
  cases in unit and API integration tests (`apps/api`, `apps/cli`, `apps/web`).

## What Runs Where in CI

| Flow / Fixture | All-in-one (`smoke-install`) | K8s Preview (`preview`) | OpenShift (`openshift`) | Local Skaffold (`--s3`) |
| :--- | :---: | :---: | :---: | :---: |
| Auth, RBAC, Local scan, Secrets, Vector search | Yes | Yes | Yes | Yes |
| External `POSTGRESQL` scan (PII) + Cross-source join + Lineage | Yes | Yes | Yes | Yes |
| SQL query, Excel join, Exports, Column masking | Yes | Yes | Yes | Yes |
| Data Quality rule + ODCS v3.2 Contract round-trip | Yes | Yes | Yes | Yes |
| Workflow + Python library install (`uv`) + Data Product + ODPS | Yes | Yes | Yes | Yes |
| PostgreSQL workflow storage + Multi-workflow Data Product | Yes | Yes | Yes | Yes |
| Owner consent hold & approve | Yes | Yes | Yes | Yes |
| Data Product proposal + Masking propagation + Ossie Metrics | Yes | Yes | Yes | Yes |
| Tenant MCP (`/mcp/`) | Yes | Yes | Yes | Yes |
| SQL Gateway (`psql`) | Yes (Linux) | — | Yes (Route) | Optional (`SMOKE_PSQL`) |
| Restart durability (`@after-restart`) | Yes | Yes | — | Optional |
| Spark Connect & Mailpit emails | — | — | — | Yes |

## Seeding & Fixtures

`scripts/smoke/seed.sh` seeds both Docker (`SMOKE_TARGET=docker`) and Kubernetes
/ OpenShift (`SMOKE_TARGET=k8s`):

1. **File corpus (`docker/fixtures/smoke/`):** `deploy-notes.txt` (fake AWS &
   DB credentials), `orders.csv` (6 rows), and `returns.xlsx` (2 sheets).
   Mounted as ConfigMap `classifyre-smoke-fixture` at `/mnt/corpora/smoke` on
   Kubernetes/OpenShift, or bind-mounted at `/data/smoke` in Docker.
2. **Sales PostgreSQL fixture (`development/odbc-smoke/`):** lightweight
   non-root Postgres (`sales.customers`, `sales.orders`, views `large_orders` →
   `vip_customers`, `support_notes`). Auto-detected by `seed.sh` as
   `SMOKE_LINEAGE_PG_HOST` on K8s/OpenShift and passed from `smoke.sh` in Docker.
3. **S3 workflow result store (`development/dev-s3/`):** SeaweedFS on K8s /
   OpenShift (`SMOKE_S3_*`). All-in-one stores workflow results locally.
4. **Keycloak users:** creates/replaces `smoke-admin` (in `/admins`) and
   `smoke-viewer` (in `/smoke-viewers`) with random passwords and writes
   `apps/e2e/.env`.

## Running Locally Against Skaffold

Start the local dev stack (`./scripts/dev/start.sh --s3`) and web app
(`bun run web:dev` on `http://localhost:3000`), then:

```bash
NS=classifyre-dev RELEASE=classifyre BASE_URL=http://localhost:3000 bash scripts/smoke/seed.sh
cd apps/e2e && bunx playwright install chromium && bunx playwright test
NS=classifyre-dev RELEASE=classifyre bash scripts/smoke/teardown.sh
```

Run a single test by title while iterating:

```bash
cd apps/e2e && bunx playwright test --grep "quality rule"
```

Include the SQL gateway `psql` check locally:

```bash
SMOKE_PSQL="docker run --rm --network host --entrypoint env -e PGPASSWORD -e CA -e SQL postgres:18-alpine" \
  bunx playwright test --grep "psql connects"
```

## Extending the P0 Suite

When you add or change a critical user-facing capability:

1. Reuse the shared `P0State` in `tests/flows/` instead of creating a new
   workspace or re-scanning existing sources.
2. Add your test to the matching module under `tests/flows/` (or add a new
   module and register it in `tests/smoke.spec.ts`).
3. Use `data-testid` selectors exclusively — add `data-testid` attributes to
   `apps/web` components whenever missing.
4. Keep external dependencies lightweight and OpenShift-safe (`restricted-v2`/
   `restricted-v3` SCC, no root, small memory requests).
5. Preserve `@before-upgrade` and `@after-restart` tags so upgrade and restart
   jobs in `ci.yml` and `preview.yml` continue to work.
6. Verify locally against Skaffold before pushing, then confirm all three CI
   targets (`smoke-install`, `preview`, `openshift`) pass on your PR branch.
