---
status: proposed
date: 2026-12-24
---

# Spark is an optional engine, run by the customer, over Spark Connect

## Context and Problem Statement

Some workflows need more than one process can compute, or use code written for Spark. Classifyre should use a Spark the customer has, without needing one. This is built ([WF §5b](../prd/WF-workflows.md)); this record describes it as it is.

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

- **A source that is no source.** `packages/schemas/src/engine-sources.ts` lists such types, and scans, schedules, sampling, bulk changes and counts ask it. Its page and the lists of assets, findings and scans show what the workflows on it built, for reading, triage and export. Only a purge of assets does not reach through it.
- **Who sees it.** Its address and version, like every configuration, only people who can change the source. Everybody who sees sources sees that it exists and what runs on it, as far as they may see workflows.
- **What is refused, on saving and again in the job:** a token without TLS, and addresses that never are a Spark server, such as the metadata service of a cloud. Private addresses are allowed, since that is where a customer's Spark usually is. The job also checks what the name resolves to. In a cluster, `networkPolicy.cliJobs` enforces the same in the network, for every job; it is off by default, because sign-in through a cloud's workload identity needs the metadata service.
- **The client** is `pyspark-client` in the server's version, installed once per version next to the packages of the job, never in place of them.
- **The session** ends before the job hands in its result, and also when the run fails or is stopped.

The review advised a preview. The maintainer decided against it on 2026-12-24, so the limits are documented instead of covered by a label: [1 GB per input](../../apps/documentation/docs/sources/spark-connect.mdx), and a Spark server does not separate its users from each other.

Next step: Spark reads larger inputs from storage, with a credential limited to one run.

### Consequences

- Good: optional, and nothing to operate
- Good: encryption, test, grants and audit of sources apply unchanged
- Bad: at 1 GB per input it helps with existing Spark code, not with large tables
- Bad: the author's code can read Spark's sign-in
- Bad: a source that is no source needs exceptions in many places, accepted for one engine. Before a second, source types say what they can do
- Bad: the client is installed at run time, which needs a package index
- Bad: without a preview, changes to `ctx.spark`, `ctx.spark_read` and the settings of the source have to stay compatible from the first release

### Confirmation

`apps/cli/tests/test_workflow_spark.py`, `apps/api/src/validation.service.spec.ts` (what is refused), and the Spark case of `apps/e2e`, which today runs only where a Spark address is set: on the skaffold stack, not in CI. Until CI has a Spark server, run it by hand before a release. Tried with open-source Spark 4.3.0 only, not with Databricks.

## More Information

- [Review](../architecture/reviews/2026-12-24-workflows.md#spark)
