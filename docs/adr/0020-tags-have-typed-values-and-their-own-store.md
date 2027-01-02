---
status: proposed
date: 2027-01-02
---

# Tags have typed values and a store of their own

## Context and Problem Statement

A tag ("Department: Finance") can only be set by a notebook today, its value is free text, and it is stored as a finding. Scans resolve findings, people purge them, and each one carries a priority. So a tag cannot be relied on, a person cannot set one, and columns, Data Products and lineage links cannot have any. Tags shall become something people set, notebooks may propose, and masks depend on. Where is such a value kept, and who decides when a person and a scan disagree?

## Decision Drivers

- What a person decided is never changed by a scan, a purge or a redeployment
- One value counts, for every screen, filter and mask
- A mistake in a tag must not fail a scan
- Masks are worked out in one place ([ADR 0007](0007-governed-reads-run-in-duckdb-with-a-warm-worker.md))
- PostgreSQL stays the only store ([ADR 0003](0003-postgresql-is-the-only-state-store.md))
- Notebooks and tags that exist keep working

## Considered Options

- A table of its own for what is tagged, with the definition staying a custom detector
- Leave it as it is: tags are findings, with an endpoint so that people can create them
- Values in the metadata of assets
- Tags as terms of the glossary

## Decision Outcome

Proposed: **a table of its own, `tag_assignments`, with the definition staying a custom detector of type `TAG`.**

- **Every author has a row of their own**: a person, each source whose notebook says something, and later rules. A scan only ever touches the rows of its own source.
- **Person, then scan, then rule.** A trigger in the database marks the one row that counts, so that no reader can work it out differently. Removing a value is a decision too, and is stored.
- **The value is typed.** The definition is compiled to JSON Schema in one place (TypeScript). The API checks with it and decides; the CLI runs the same schema to warn earlier.
- **A finding becomes an optional effect** of a tag. Existing tags go on creating them.
- **A tag may protect columns.** It is a second input to the existing rule for masks, not a second rule.
- **Lineage links are known by their two ends and the relation,** because rows of connections are replaced.

### Consequences

- Good: what people set survives every scan and purge
- Good: columns, Data Products and links can be tagged, and lists can be filtered by an index
- Good: a wrong tag is a warning
- Bad: a tag that also creates findings has its value in two places. The table is the truth, and a test compares them
- Bad: a trigger holds logic outside the application, and has to be off while a workspace is copied, like the others
- Bad: one list holds detectors and tags, which are different things. This avoids a second catalogue of keys for notebooks
- Bad: whoever may set a protecting tag can mask a table for others. Such tags start with "owners and stewards only"

### Confirmation

To be written with the code: a specification on PostgreSQL for who wins; shared cases for values that the API and the CLI both run; the P0 test `apps/e2e/tests/flows/tags.ts`, which sets a tag, scans again and purges.

## More Information

- PRD: [Tags people can trust](../prd/tags/README.md), with the options compared and what other tools do
- Why not metadata: every scan overwrites it, and it has no author
- Why not the glossary: a term says what something means ([ADR 0019](0019-business-objects-are-terms-of-the-glossary.md)) and has no value, and "Keep for: 10 years" needs one
