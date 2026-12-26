---
status: proposed
date: 2026-12-24
---

# Workflows build governed tables, kept as files

## Context and Problem Statement

A Data Product is a live query or a table built elsewhere. Customers without an ETL tool cannot build a table at all. Workflows were built to solve this ([WF](../prd/WF-workflows.md)) before this decision was written. The [review](../architecture/reviews/2026-12-24-workflows.md) compares the options in detail.

## Decision Drivers

- Masks, row filters and the record of a read apply to the builder too
- No new service in either deployment
- A result is checked before anyone reads it
- Python must not stay the only way to build a table

## Considered Options

- Only connect to outside tools
- Extend custom sources with governed reads
- Own workflows, with results that belong to them
- Own workflows, with results as managed tables that any producer can publish
- Include an orchestrator such as Airflow or Dagster

## Decision Outcome

**Own workflows, with results that belong to them.** This describes what is built.

- **Results** are whole Parquet files in object storage, one per version, so a job only ever gets a link to one file. They are bound to the workflow that built them: data query, scans, assets, findings and explore ask `workflows` where the files are.
- **Every result is a source of its own**, of type `WORKFLOW`, so scans, findings, lineage and masks apply unchanged. It is hidden in the list of sources and found from its workflow. Only the workflow starts a scan of it, because the scan decides who may read a column.
- **Check, then publish.** A run stages its files, a scan reads them, and only then do they replace the version before.
- **Runs wait for a place.** An installation runs `MAX_CONCURRENT_WORKFLOWS` jobs at once (2 unless set, 4 in the chart), a workspace `MAX_CONCURRENT_WORKFLOWS_PER_WORKSPACE`. Tests and single cells have as many places again, so that people who edit do not wait for schedules. The rest stays `PENDING`, runs a person started before scheduled ones. The database allows one active run per workflow and kind.
- **Files go when their owner goes.** Copies of what was read are deleted until that has worked. The files of older versions are deleted once. Deleting a workspace or a tenant deletes everything it stored in object storage before its schemas; if that fails, the deletion is tried again.

Managed tables as a component of their own were the first proposal. The maintainer accepted the binding to workflows on 2026-12-24, because a workflow is the only producer. It is looked at again when there is a second one, such as a scheduled SQL statement.

### Consequences

- Good: customers without ETL can build tables, governed from the read to the result
- Good: scans, findings, lineage and masks need no second implementation for results
- Bad: we own scheduling, versions and clean-up of user code
- Bad: results are durable data outside PostgreSQL, so a backup needs both (bends ADR 0003, see G-06)
- Bad: `workflows` is part of the import cycle of the API, and five parts import from it (G-19, accepted)
- Bad: 5 GB per table and no append. DuckLake and Iceberg are looked at again when that is needed
- Bad: with a share for each, up to twice the limit in jobs can run at once, and nodes are planned for that
- Bad: a place that becomes free in one workspace is noticed by another at its next tick, up to a minute later

### Confirmation

`workflow-runs.service.spec.ts` (places, order, one run at a time, clean-up), `workflow-results-scan.spec.ts` (only the workflow scans its results) and `workspace-files.service.spec.ts`, which fails when a part of the API stores objects without saying how they are deleted.

## More Information

- Bends: [ADR 0003](0003-postgresql-is-the-only-state-store.md). Follows: [0006](0006-scans-and-user-code-run-in-short-lived-cli-processes.md), [0007](0007-governed-reads-run-in-duckdb-with-a-warm-worker.md), [0011](0011-user-code-is-separated-by-process-and-job.md), [0012](0012-object-storage-is-optional-and-s3-compatible.md)
