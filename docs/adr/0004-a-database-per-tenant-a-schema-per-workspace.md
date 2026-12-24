---
status: accepted
date: 2026-11-07
---

# A database per tenant, a schema per workspace

## Context and Problem Statement

Tenants were a column. One missed condition in one query could show a tenant's data to another, and a tenant could not be backed up, moved or deleted alone.

## Decision Drivers

- A mistake in a query must not cross tenants
- Back up, move and delete one tenant
- Affordable for many small tenants

## Considered Options

- A database and login per tenant, a schema per workspace
- One database with a `tenant_id` column
- Row-level security in one database
- A schema prefix per tenant in one database
- A database server per tenant

## Decision Outcome

Chosen: a control database (tenants, workspaces, grants, people) and one database with its own login per tenant. In it, each workspace has one schema for data and one for its queues. The control database stores which server a tenant is on, so a tenant can get a server of its own.

### Consequences

- Good: the database itself refuses a query that reaches for another tenant
- Good: backup, move and deletion work per tenant
- Bad: every migration runs once per workspace schema
- Bad: connections grow with active workspaces; pools are capped and evicted
- Bad: the API's database login needs `CREATEDB` and `CREATEROLE`
- Bad: workspace addresses are unique across tenants, so a taken address reveals that it exists (accepted)

### Confirmation

Tests under `apps/api/src/namespace` and `apps/api/src/registry`. Any feature that reads across tenants needs its own decision.

## More Information

- Recorded afterwards, on 2026-12-24, from the code and the documents below.
- [TEN: tenant isolation](../prd/TEN-tenant-isolation-and-cloud.md), section 7 for the alternatives
