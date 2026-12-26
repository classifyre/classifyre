---
status: proposed
date: 2026-12-26
---

# The API writes results of workflows into databases of customers

## Context and Problem Statement

Until now Classifyre only read from databases. Many customers have PostgreSQL or Databricks but no S3, and want the tables a workflow builds where their other tables are. That needs a sign-in that may write, used on behalf of code somebody typed. This is built ([WF §5e](../prd/WF-workflows.md)); this record describes it as it is.

## Decision Drivers

- The author's code never gets the sign-in of a data source: with it, it could read every raw table
- Readers never see a table that is half written or not checked
- Classifyre changes nothing in the database but what it made

## Considered Options

- The job sends the rows to the API, which writes them (as built)
- The job signs in to the database and writes by itself
- A second process next to the job that holds the sign-in
- Leave it as it is: files in S3 only

## Decision Outcome

Proposed: **the API writes, with the sign-in of the source, and only into the schema `classifyre_results`.** Two types can take tables: PostgreSQL and Databricks.

- **Rows pass through the API** as a stream and are not kept there: `COPY` for PostgreSQL, a Parquet file in a volume for Databricks. This goes against "large files never pass through the API's memory" in [ADR 0012](0012-object-storage-is-optional-and-s3-compatible.md) only so far that the API carries them; it never holds a table.
- **The job has its run token and nothing else.** The token stages declared outputs of one run, while that run is active.
- **Staged, checked, published:** a run fills tables of its own, the scan reads them, and publishing points a view at the new one.
- **One schema is ours.** Scans of the source skip it, and queries refuse it for tables of the source itself.
- **Who may write there** is asked as for S3 ([ADR 0015](0015-storage-for-files-is-a-source.md)).

Letting the job sign in would give the sign-in to the author's code. A second process per run is a cleaner separation, but another image, another address and another way to authenticate; it is the next step if carrying rows costs the API too much.

### Consequences

- Good: works without S3, and results are ordinary tables for tools that read the database
- Good: the sign-in stays where the other ones are
- Bad: large results take network and time of the API pods
- Bad: whoever may read the schema in the database reads rows past Classifyre, without masks for them. The form and the [documentation](../../apps/documentation/docs/deployment/storage.mdx) say so
- Bad: one read is limited to 256 MB there, since a database cannot take the copy of a read through a signed link. S3 has 5 GB
- Bad: a sign-in given for scanning now needs to write, create and drop tables
- Bad: Databricks was only tried against a stand-in of its interface

### Confirmation

`apps/api/src/storage/postgres-tables.spec.ts` and `databricks-tables.spec.ts`; the smoke test in `apps/e2e` keeps results in PostgreSQL.

## More Information

- Code: `apps/api/src/storage/result-tables.ts`, `postgres-tables.ts`, `databricks-tables.ts`; `PUT outputs/:name/rows` in `apps/api/src/workflows`
