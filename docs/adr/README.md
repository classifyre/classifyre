# Architecture decisions

Why the system is built the way it is. One file per decision, in the [MADR](https://adr.github.io/madr/) format. What the system looks like is in [docs/architecture](../architecture/README.md).

| No. | Decision | Status | Date |
| --- | --- | --- | --- |
| [0001](0001-describe-the-architecture-as-code.md) | Describe the architecture as code, with C4 and decision records | accepted | 2026-12-24 |
| [0002](0002-one-api-image-with-process-roles.md) | One API image with process roles | accepted | 2026-07-18 |
| [0003](0003-postgresql-is-the-only-state-store.md) | PostgreSQL is the only state store | accepted | 2026-03-30 |
| [0004](0004-a-database-per-tenant-a-schema-per-workspace.md) | A database per tenant, a schema per workspace | accepted | 2026-11-07 |
| [0005](0005-keycloak-says-who-classifyre-says-what.md) | Keycloak says who, Classifyre says what they may do | accepted | 2026-11-09 |
| [0006](0006-scans-and-user-code-run-in-short-lived-cli-processes.md) | Scans and user code run in short-lived CLI processes | accepted | 2026-03-30 |
| [0007](0007-governed-reads-run-in-duckdb-with-a-warm-worker.md) | Governed reads run in DuckDB, with a warm worker | accepted | 2026-11-21 |
| [0008](0008-sql-gateway-with-a-stateless-catalog-sidecar.md) | A SQL gateway with a stateless catalogue sidecar | accepted | 2026-11-25 |
| [0009](0009-two-deployments-from-the-same-images.md) | Two deployments from the same images | accepted | 2026-09-10 |
| [0010](0010-credentials-are-encrypted-in-the-application.md) | Credentials are encrypted in the application | accepted | 2026-03-30 |
| [0011](0011-user-code-is-separated-by-process-and-job.md) | User code is separated by process and job, not sandboxed | accepted | 2026-12-24 |
| [0012](0012-object-storage-is-optional-and-s3-compatible.md) | Object storage is optional and S3-compatible | accepted | 2026-12-23 |
| [0013](0013-workflows-build-governed-tables.md) | Workflows build governed tables, kept as files | proposed | 2026-12-24 |
| [0014](0014-spark-is-an-optional-engine-over-spark-connect.md) | Spark is an optional engine, run by the customer, over Spark Connect | proposed | 2026-12-24 |
| [0015](0015-storage-for-files-is-a-source.md) | Storage for files is a source, not a setting of the installation | proposed | 2026-12-25 |
| [0016](0016-the-api-writes-results-into-databases-of-customers.md) | The API writes results of workflows into databases of customers | proposed | 2026-12-26 |
| [0017](0017-email-goes-through-a-mail-server-of-the-customer.md) | Email goes through a mail server of the customer | proposed | 2026-12-27 |
| [0018](0018-the-metric-compiler-of-apache-ossie-is-copied.md) | Metrics are compiled with a copy of Apache Ossie's compiler, at one fixed commit | proposed | 2026-12-27 |
| [0019](0019-business-objects-are-terms-of-the-glossary.md) | Business objects are terms of the glossary, not a second vocabulary | proposed | 2026-12-27 |
| [0020](0020-tags-have-typed-values-and-their-own-store.md) | Tags have typed values and a store of their own | proposed | 2027-01-02 |

Decisions 0002 to 0012 were recorded afterwards, from the code and the PRDs. Their date is when the decision was made or built.

## When to write one

Write a decision when a change does one of these:

- adds, removes or replaces something that runs, stores state, or is needed from outside (a service, a database, a broker, a cloud service);
- changes who can reach what: a trust boundary, a credential, a new way to read rows;
- changes how tenants or workspaces are kept apart;
- makes Kubernetes and the all-in-one image differ in what they can do;
- adds a second way to do something that has one;
- is costly to undo, or goes against an accepted decision.

A new endpoint, connector, detector, queue or table in an existing component needs none.

## How

1. Copy [template.md](template.md) to the next free number.
2. Name at least two real options, one of them "leave it as it is" where that is possible.
3. Set the status to `proposed` and add a row above. **A person accepts it, never an agent.**
4. An accepted decision is not rewritten. A new one replaces it: set the old status to `superseded by ADR-NNNN`.

PRDs in [docs/prd](../prd/README.md) say what to build and how. When a PRD contains a decision of the kind above, record it here and link the PRD.
