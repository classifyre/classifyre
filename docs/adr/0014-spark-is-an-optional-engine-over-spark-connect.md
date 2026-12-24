---
status: proposed
date: 2026-12-24
---

# Spark is an optional engine, run by the customer, over Spark Connect

## Context and Problem Statement

Some workflows need more than one process can compute, or use code written for Spark. Classifyre should use a Spark the customer has, without needing one. This is built ([WF §5b](../prd/WF-workflows.md)) but was not decided in writing.

## Decision Drivers

- Installations without Spark lose nothing
- Spark sees masked rows only, and gets no key of the platform
- No large new part to operate

## Considered Options

- No Spark: DuckDB in the job, up to 5 GB per table
- The customer's Spark over Spark Connect; the job sends the rows (as built)
- The same, but Spark reads the masked copy from object storage
- Start Spark ourselves through a Kubernetes operator

## Decision Outcome

Proposed: **the customer's Spark over Spark Connect, released as a full feature, not as a preview.** The job sends masked rows, up to 1 GB per input. Spark has a sign-in of its own, for an account that can only compute; the sign-in of a data source is never used for code. The connection is kept as a source of type `SPARK_CONNECT`.

The review advised a preview. The maintainer decided against it on 2026-12-24, so the limits are documented instead of covered by a label: [1 GB per input](../../apps/documentation/docs/sources/spark-connect.mdx), and a Spark server does not separate its users from each other.

Next step: Spark reads larger inputs from storage, with a credential limited to one run.

### Consequences

- Good: optional, and nothing to operate
- Good: encryption, test, grants and audit of sources apply unchanged
- Bad: at 1 GB per input it helps with existing Spark code, not with large tables
- Bad: the author's code can read Spark's sign-in
- Bad: a source that is no source needs exceptions. Before a second engine, source types say what they can do
- Bad: the client is installed at run time, which needs a package index
- Bad: without a preview, changes to `ctx.spark`, `ctx.spark_read` and the settings of the source have to stay compatible from the first release

### Confirmation

`apps/cli/tests/test_workflow_spark.py`, and the Spark case of `apps/e2e`, which today runs only where a Spark address is set: on the skaffold stack, not in CI. Until CI has a Spark server, run it by hand before a release. Tried with open-source Spark 4.3.0 only, not with Databricks.

## More Information

- [Review](../architecture/reviews/2026-12-24-workflows.md#spark)
