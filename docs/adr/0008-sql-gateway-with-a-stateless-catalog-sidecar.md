---
status: accepted
date: 2026-11-25
---

# A SQL gateway with a stateless catalogue sidecar

## Context and Problem Statement

BI tools only speak database protocols, and explore a database through dozens of `pg_catalog` queries before they read a row. The first version ran a PostgreSQL in WebAssembly per connection, at 150 to 450 MB each.

## Decision Drivers

- Existing drivers work unchanged
- Dozens of open connections per pod
- The same masks, row filters and audit as in the app

## Considered Options

- Our own gateway with a native PostgreSQL that holds only the catalogue
- PostgreSQL in WebAssembly per connection
- A real PostgreSQL with foreign tables

## Decision Outcome

Chosen: the gateway speaks the PostgreSQL protocol, signs in with SCRAM, and answers catalogue questions from a PostgreSQL next to it. That one holds empty tables, one locked-down database per set of visible tables, and no state. Data queries take the path of ADR 0007.

### Consequences

- Good: real drivers get real catalogue answers
- Good: the sidecar can be lost at any time: it has no rows
- Bad: a crash of the sidecar ends every session of its pod
- Bad: we maintain protocol code

### Confirmation

The client statement tests in CI, and `development/bi-smoke` against real tools.

## More Information

- Recorded afterwards, on 2026-12-24, from the code and the documents below.
- [SG: native catalogue](../prd/SG-sql-gateway-native-catalog.md)
- [BIC: BI clients](../prd/BIC-bi-client-compatibility.md)
