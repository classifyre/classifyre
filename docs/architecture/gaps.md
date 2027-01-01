# Gaps, debt and next steps

What we know is weak, with evidence. Found by reading the code on 2026-12-24, unless an entry says it was tried. Security findings are not listed here: see [README](README.md#security-findings).

**Impact:** high = blocks growth, safe operation or due diligence; medium = costs time or trust regularly; low = tidy up.
**Status:** `open`, `decide` (a person has to choose), `accepted` (chosen, with its price), `planned`, `done`.

| | Gap | Impact | Effort | Status |
| --- | --- | --- | --- | --- |
| [G-01](#g-01) | API modules all depend on each other | high | L | decide |
| [G-02](#g-02) | Live updates do not cross processes | medium | S | decide |
| [G-03](#g-03) | The encryption key cannot be changed | high | M | decide |
| [G-04](#g-04) | Three parts run once by default | high | M | open |
| [G-05](#g-05) | Health checks do not notice a lost database | medium | S | done |
| [G-06](#g-06) | No tested way to restore an installation | high | M | open |
| [G-07](#g-07) | Following a scan costs more the longer it runs | medium | M | open |
| [G-08](#g-08) | Upgrades slow down with every workspace | medium | M | open |
| [G-09](#g-09) | The package cache blocks scans on several nodes | medium | S | decide |
| [G-10](#g-10) | Kubernetes warnings never reach a failed scan | low | XS | done |
| [G-11](#g-11) | No service levels, alerts or load figures | high | M | open |
| [G-12](#g-12) | The build has no code scanning or code owners | medium | S | open |
| [G-13](#g-13) | Telemetry in the all-in-one image contradicts its documentation | medium | XS | done |
| [G-14](#g-14) | Documents that contradict the code | medium | S | open |
| [G-15](#g-15) | Two files name the wrong licence | medium | XS | done |
| [G-16](#g-16) | Deleting a workspace leaves files behind | high | S | done |
| [G-17](#g-17) | Nothing limits how many workflows run at once | high | S | done |
| [G-18](#g-18) | Workflow runs can start twice, and their clean-up grows | medium | S | done |
| [G-19](#g-19) | Result tables belong to workflows | medium | M | accepted |
| [G-20](#g-20) | Two ways to run user code from the API | medium | M | open |
| [G-21](#g-21) | Every subscription to live updates is refused | medium | XS | done |
| [G-22](#g-22) | The check of a metric draft lives in one API process | low | M | open |
| [G-23](#g-23) | "Which table holds this" reads every published version | low | S | open |
| [G-24](#g-24) | Optional `hive` dependency group uses unmaintained packages | low | S | open |
| [G-25](#g-25) | Realm setup still spawns ~18 short-lived JVMs | medium | S | open |
| [G-26](#g-26) | CLI image weighs 2.48 GB | low | M | open |

## Order

1. **This week:** the easy part of G-14. Small, certain, and the first things an examiner finds.
2. **Before the next larger customer:** G-06, G-11, G-12, then G-03.
3. **Before more teams work on the API:** G-01, G-20.
4. **When an installation needs it:** G-02, G-04, G-07, G-08, G-09.

## Details

### G-01

**API modules all depend on each other.** 41 of the 50 folders in `apps/api/src`, and the services that lie loose beside them, form one import cycle. `data-products.service.ts` has 9,093 lines, `cli-runner.service.ts` 7,061 and `mcp-server.factory.ts` 5,698 (2026-12-27). Metrics came in files of their own, of which `product-semantics.service.ts` (1,754) is the next to split; *Glossary* and *Data Products* depend on each other since then ([ADR 0019](../adr/0019-business-objects-are-terms-of-the-glossary.md)).

- **Effect:** no part can be changed, tested or moved out alone. Start-up order problems show up as a hanging boot; `app.module.ts` works around them with tokens.
- **Direction:** do not split into services. Freeze first: a CI rule (for example dependency-cruiser) that allows today's dependencies and refuses new ones. Then move loose services into their component, and cut the cycle at the component boundaries of the model. Split the three largest files when they are next changed.
- **Decide:** the allowed dependencies between components, as a decision record.

### G-02

**Live updates do not cross processes.** The three WebSocket gateways send to clients of their own process only, and no Socket.IO adapter is configured. The comment in `case-board.gateway.ts` says so. With two API pods and a separate worker, a browser misses what happens in the others, such as every update of a scheduled scan.

- **Effect:** progress and notifications arrive late or after a reload. Nothing is lost: state is in the database, the case board refetches every minute, and the log view polls. Logs of a running scan are visible from other pods only with object storage.
- **Direction:** a Socket.IO adapter over PostgreSQL, which fits [ADR 0003](../adr/0003-postgresql-is-the-only-state-store.md), or drop the sockets and poll everywhere.

### G-03

**The encryption key cannot be changed.** All credentials are encrypted with one key, and the stored value does not say which. The production guide says to keep the key unchanged.

- **Effect:** after a suspected leak, or for a yearly key change that a customer's policy asks for, every credential has to be entered again. One key covers all tenants.
- **Direction:** put a key id into the stored value and accept several keys, one of them for writing. Add a command that encrypts again. Then a key per tenant, wrapped by the installation's key, which also makes a customer's own key service possible.

### G-04

**Three parts run once by default:** the worker, the SQL gateway and the identity server, which is also stopped before its successor starts.

- **Effect:** a lost node means no background work, no BI access or no sign-in until the pod is back.
- **Direction:** the chart can already run two of each. Test it, and ship a values file for high availability with disruption budgets and spreading over nodes.

### G-05

**Health checks did not notice a lost database.** Liveness and readiness of the API both asked `/ping`.

- **Done 2026-12-29:** `GET /health/ready` checks the control database with a 2-second timeout and returns 503 when unreachable. Both the Helm readiness probe and the all-in-one `HEALTHCHECK` now probe `/health/ready`, while liveness stays on `/ping` so database blips do not restart pods.

### G-06

**No tested way to restore an installation.** The guides say to back up before an upgrade and show `pg_dumpall`. A complete restore needs four things from the same moment: all databases, the identity database, the encryption key and object storage. No document covers them together, and no test restores them.

- **Effect:** recovery time and possible data loss are unknown. Both are standard questions in due diligence.
- **Direction:** one page on backup and restore for both deployments, a restore test in CI on the all-in-one image, and measured figures.

### G-07

**Following a scan costs more the longer it runs.** The launcher reads a Job's whole log every two seconds (`syncJobLogs`), in the process that started it.

- **Effect:** load on the Kubernetes API grows with the length of the log and the number of scans.
- **Direction:** follow the log as a stream or read only what is new, and watch Jobs instead of polling them.

### G-08

**Upgrades slow down with every workspace.** Before the API answers, every workspace schema gets the new migrations: four tenants at a time (`TENANT_MIGRATION_CONCURRENCY`), the workspaces of one tenant one after the other, all under one lock. Schemas that are up to date are skipped, and a tenant that fails does not stop the others. There are 318 migrations, and a brand-new workspace runs them all (~40 s in the all-in-one container, measured 2026-12-31).

- **Effect:** first-boot, workspace creation, and upgrade time grow linearly with workspace count, most for one tenant with many.
- **Direction:** measure with 100 workspaces in one tenant. Then a combined starting point for new schemas, and migrations as a separate step before the rollout.

### G-09

**The package cache blocks scans on several nodes.** It is a `ReadWriteOnce` volume that every CLI job mounts. `values.yaml` warns that Jobs on a second node hang.

- **Effect:** the default chart does not run scans in parallel on a cluster with several nodes.
- **Direction:** no shared volume by default. Put the common packages into the image, or let each Job have its own cache, filled from a mirror.

### G-10

**Kubernetes warnings never reached a failed scan.** The API asked for the events of a failed pod, but its role in `rbac.yaml` did not allow `events`, and the refusal was swallowed (`fetchPodWarningEvents`).

- **Done 2026-12-29:** `rbac.yaml` grants `get` and `list` on `events`, and `fetchPodWarningEvents` logs a refusal warning once instead of swallowing errors silently.

### G-11

**No service levels, alerts or load figures.** Traces, metrics and logs can be exported, and `helm/otel-receiver` brings dashboards and an alert manager, but no alert rules, and the targets in `CLAUDE.md` (answers under a second, 100 documents a minute) are not measured anywhere we found.

- **Direction:** five signals to begin with: request errors and time, queue age, failed scans, query time, and database connections. Alert rules in `helm/otel-receiver`. A load test before each minor release, with its results kept.

### G-12

**The build has no code scanning or code owners.** Images are scanned, signed and shipped with a bill of materials, and new dependencies are reviewed. Missing in the workflows: static analysis of our own code, a search for committed secrets, and `CODEOWNERS`. Some actions are pinned to a tag instead of a commit. What is switched on in GitHub's settings was not checked.

- **Direction:** CodeQL for TypeScript and Python, secret scanning, commit pins kept current by Dependabot, and owners for `identity`, `data-query`, `helm` and `docs/adr`.

### G-13

**Telemetry in the all-in-one image contradicted its documentation.** `docker/README.md` says there is no telemetry you have not opted into, while `tracing.ts` exported unless `TELEMETRY_DISABLED=1` was explicitly set.

- **Done 2026-12-29:** OpenTelemetry export in `apps/api/src/tracing.ts` is now opt-in (active only when an OTLP endpoint or `CLASSIFYRE_TELEMETRY=true` is configured), and `docker/entrypoint.sh` defaults `TELEMETRY_DISABLED=1` when no OTLP endpoint is set.

### G-14

**Documents that contradict the code.**

- `CLAUDE.md`: `pgcrypto` for credentials (it is AES-GCM in the application), `base-plan.md` and the plugin interfaces under `core/api` (do not exist), a static frontend and Python 3.11 in the Docker section.
- `README.md` links to `docs/architecture/PLUGIN_SYSTEM.md`, which does not exist.
- Comments in the API, the CLI and the chart say "the API has no user authentication". It always has.
- `docs/prd/00` and `S1` plan an enterprise edition; IAM §9.1 draws the all-in-one image without sign-in; WF §9 contains an unfilled `@@WF7@@`.
- ~~`docker/README.md` leaves the query worker and the catalogue database out of its process table.~~ *(Updated 2026-12-31.)*

### G-15

**Two files named the wrong licence.** The OpenAPI document (`apps/api/src/main.ts`) said MIT while `apps/cli/pyproject.toml` was updated earlier.

- **Done 2026-12-29:** Updated the OpenAPI specification license in `apps/api/src/main.ts` to `Apache-2.0`.

### G-16

**Deleting a workspace left files behind.** Only its uploads were removed; workflow tables and scan logs stayed in object storage.

- **Done 2026-12-24:** every part that stores objects registers how it deletes those of a workspace (`WorkspaceFilesService`). Deleting a workspace or a tenant goes through all of them before it drops the schemas, and a failure keeps the deletion open for the next try. A test fails for a new user of object storage that does not register.

### G-17

**Nothing limited how many workflows run at once.** Thirty workflows scheduled for 6:00 asked for 120 GB.

- **Done 2026-12-24:** a limit per installation and per workspace; the rest waits as `PENDING` ([WF §5d](../prd/WF-workflows.md)). Test runs and cells have a share of their own, with the same limits.

### G-18

**Workflow runs could start twice, and their clean-up grew.**

- **Done 2026-12-24:** a unique partial index on active runs, clean-up that marks what is gone and touches it once, cell output dropped with the files, and copies deleted until it has worked.

### G-19

**Result tables belong to workflows.** Data query, scans, assets, findings and explore import from `apps/api/src/workflows` to find result files. Nothing else can produce such a table, and `workflows` is part of the import cycle (G-01).

- **Accepted by the maintainer on 2026-12-24:** a workflow is the only producer. See [ADR 0013](../adr/0013-workflows-build-governed-tables.md).
- **Again when:** a second producer is wanted, such as a scheduled SQL statement. Then managed tables become a component of their own.

### G-20

**Two ways to run user code from the API.** Custom sources and code detectors use `NotebookExecutionService`, workflows use `WorkflowRunsService`. The first reads its result from the job's log and does not notice when the API restarted: the run stays "running" until somebody cancels it.

- **Direction:** move the first to the protocol of the second (a token per run, the job answers itself, the tick picks up lost runs), with one launcher instead of three.

### G-21

**Every subscription to live updates was refused.** `NamespacePausedGuard` read the method of a request, which a WebSocket message does not have.

- **Done 2026-12-24:** the guard passes what is not HTTP; subscribing changes nothing in a workspace. G-02 is now the limit of live updates.

### G-22

**The check of a metric draft lives in one API process.** Checking keys, links and metrics runs queries with the rights of the person who clicked, which a queued job does not have. So `ProductSemanticsService` waits for them in the API and writes the result to the draft.

- **Effect:** when that pod stops, the check is lost. It counts as failed after 15 minutes and can be started again; nothing is published without a finished one. A late result of an older check is dropped by its id.
- **Direction:** a queue job that carries a short-lived right of the person, as run tokens of workflows do. Worth it when a second thing needs to run queries for somebody in the background.

### G-23

**"Which table holds this" reads every published version.** The glossary finds the Data Products that hold a business object with a JSON path over the active versions of a workspace (`glossary-model.store.ts`), without an index.

- **Effect:** none at hundreds of Data Products. At many thousands the page of a term gets slower.
- **Direction:** a small table (product, table, object), written when a version is published. It would also cut the dependency named in G-01.

### G-24

**Optional `hive` dependency group uses unmaintained packages.** In `apps/cli/pyproject.toml`, the optional `hive` group pins `pyhive` (0.7.0, 2023), `pure-sasl` (0.6.2, 2019), and `thrift-sasl` (0.4.3, 2021). It is never baked into base images and only installs on demand for Hive sources ([2026-12-31 review](reviews/2026-12-31-competitive-performance-and-license-audit.md)).

- **Effect:** low immediate risk because it is optional, but it will break on future Python versions if left unmaintained.
- **Direction:** replace with Apache-2.0 `impyla` when next touching the Hive connector.

### G-25

**Realm setup still spawns ~18 short-lived JVMs.** Batching in `helm/classifyre/files/iam/setup-realm.sh` cut `kcadm.sh` invocations from ~55+ down to ~18 C1-only JVMs, stabilizing 2-CPU first boots, yet setup still takes ~3–5 minutes on constrained 2-CPU hosts ([2026-12-31 review](reviews/2026-12-31-competitive-performance-and-license-audit.md)).

- **Effect:** slows initial container startup and Helm upgrade hooks on small hosts.
- **Direction:** replace the `kcadm.sh` shell calls with a single-process Admin REST script so converged realm setup finishes in under two seconds.

### G-26

**CLI image weighs 2.48 GB.** Driven by `/opt/duckdb-extensions` (741 MB across 15 extensions), headless LibreOffice (~397 MB for legacy Office formats), and `pyarrow` plus transitive `pandas` (265 MB in `.venv`) ([2026-12-31 review](reviews/2026-12-31-competitive-performance-and-license-audit.md)).

- **Effect:** increases image pull time and disk usage for Kubernetes scan Jobs and the all-in-one image.
- **Direction:** audit whether transitive `pandas` can be removed from baked groups, and consider splitting rarely used database extensions or offering a slim CLI variant if pull size becomes customer friction.

## Checked, and fine

- **Deleted workspaces** lose their database schemas and queues after the retention period and, since 2026-12-24, their files (G-16).

- **Findings used to show what a column mask hides.** Fixed on 2026-11-23 (`a7db06af1`): the code hides them in REST, MCP and exports. The commit reports 13 of 13 live checks; we did not repeat them.
- **Routes without a declared capability** are refused, and a test fails for each.
- **One tenant reaching another's database** is prevented by the database login, not only by code.
