---
status: accepted
date: 2026-11-21
---

# Governed reads run in DuckDB, with a warm worker

## Context and Problem Statement

People query and join tables from different systems, and must only ever see masked columns and permitted rows. As a Kubernetes Job, every query took about five seconds.

## Decision Drivers

- Masks and row filters apply inside the query, not to its result
- Joins across sources
- About a second for an ordinary read

## Considered Options

- DuckDB per query, in a warm worker with Jobs as overflow
- A Job per query
- A permanent engine such as Trino
- Views and grants in each source

## Decision Outcome

Chosen: the API decides what a query may read; the engine enforces it on the SQL. Each query gets its own process with an isolated in-memory DuckDB. A warm worker forks these processes; ODBC and custom sources, and what the worker has no room for, run as Jobs with the same code.

REST, exports, MCP and SQL connections all use this path. There is no second way to read rows.

### Consequences

- Good: one place for masks, row filters and the record of a read
- Good: one-table reads went from about 5 s to about 1 s on the development stack
- Bad: a query is limited to one process' memory, plus disk
- Bad: ODBC and custom sources stay slow
- Bad: masks protect what is shown; somebody who may query a column can still infer from it

### Confirmation

`apps/cli/tests/test_query*.py`, `apps/api/src/data-query/*.spec.ts`. A new way to read rows must go through `apps/api/src/data-query`.

## More Information

- Recorded afterwards, on 2026-12-24, from the code and the documents below.
- [DQ: data query](../prd/DQ-data-query.md), measurements in section 9
