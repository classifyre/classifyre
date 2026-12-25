---
status: accepted
date: 2026-03-30
---

# Scans and user code run in short-lived CLI processes

## Context and Problem Statement

A scan needs Python libraries, much memory for minutes, and credentials of one source. Notebooks and workflows run code that users wrote. None of that belongs in the process that serves everybody.

## Decision Drivers

- A scan that runs out of memory must not take the API with it
- Nothing runs when there is no work
- The same code in a cluster and in one container

## Considered Options

- One process per piece of work: a Kubernetes Job, or a subprocess
- A pool of long-running Python workers
- Scans inside the API

## Decision Outcome

Chosen: the API or worker starts one CLI process per run, as a Kubernetes Job in a cluster and as a subprocess in the all-in-one image. The process gets what this run needs, posts results to the API over REST, and ends. The CLI never writes to the database.

### Consequences

- Good: memory, time and failure are limited per run
- Good: one CLI, six modes: extract, test, evaluation, notebook, query, workflow
- Bad: starting a pod takes seconds, too slow for queries (ADR 0007)
- Bad: the API needs the right to create Jobs in its namespace
- Bad: the API follows a run by polling its status and log (see G-07)
- Bad: REST ingest is the bottleneck of large scans

### Confirmation

`scripts/check-architecture.mjs` compares the job modes with the model. `scripts/check-k8s-runner-invariants.sh` checks the launcher.

## More Information

- Recorded afterwards, on 2026-12-24, from the code and the documents below.
- Code: `apps/api/src/cli-runner`
