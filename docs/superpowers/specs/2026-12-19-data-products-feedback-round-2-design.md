# Data Products: outside feedback, round 2

Status: approved 2026-12-19. Source: outside review of the live docs (a sharper version of
`docs/prd/DP_data_poroduct_feedback.md`). Extends `docs/prd/DP-data-products.md` and
[the design-first design](2026-12-17-data-products-design-first-design.md).

## Why

Most of the feedback is built already. What is left is about how the product is used:

- An upstream owner knows exactly what they agree to, and is asked again only when it matters.
- A reader sees when a product cannot be relied on, and why.
- Nobody's dashboard or agent breaks without warning.
- Data Products show up where people already work: the dashboard and governance agents.

## Goals

1. **Safer consent.**
   - A `restrict` column never reaches a product, even when the product's team owns the table.
   - The owner's request card shows the purpose, the owner, the reader groups, the columns used
     with their mask floors, and the owning group's row coverage.
   - An approval may end on a date.
   - The owner is asked again only for a new column of their table, a new owning group, or an
     ended approval.
   - An agent template can approve masked-only use (approve by exception).
2. **Trust signals.**
   - Deprecation needs an end date and may name a replacement. Both show in the list, on the
     product, on connections, to MCP and in the ODPS export.
   - The product retires at its end date.
   - Health turns degraded when a required upstream governed table fails a quality rule, freshness
     included, and says which one.
   - Certified is suspended by itself while health is not healthy.
   - A major version or a new ungoverned input needs certification again.
3. **Safe breaking changes.**
   - Before a major version, deprecation or retirement, the owner sees who uses the product:
     chained products, SQL connections with 30-day queries, and MCP reads.
   - A major version does not become the main one unless the owner says so.
   - Chains warn at depth 3 and are refused above 5.
4. **Daily pages.**
   - The dashboard's "Waiting on you" lists consent requests.
   - "Mine" lists the products a person owns, stewards or builds.
   - Governance agents see those products.
5. **AI-chat leftovers.**
   - Undo works after a reload, on the same product.
   - No English-only text is left in the chat.
   - The 900-line provider is split.
   - One shared wording of a proposed change.

## Non-goals

- `executionMode` / `protocol` fields on ports. They come with a second execution mode.
- Approvals scoped to specific reader groups.
- Per-reader-group row filters on ports. Ports are assets, and the asset row filters apply.
- dbt, Python and materialized ports.

## Approaches

| Decision            | Chosen                                                                                           | Rejected                                                                   |
| ------------------- | ------------------------------------------------------------------------------------------------ | -------------------------------------------------------------------------- |
| Re-asking an owner  | Store what was approved (columns, owning group, end date) on the consent row and compare on save | Versioned consent rows: more rows, the same answer                         |
| Certification decay | A `certification_state` (`active` / `suspended` / `recertify`) next to `badge = certified`       | New badge values: list filters and the ODPS export would change            |
| Undo after reload   | The snapshot kept in the saved chat message, size-capped, used only on the same product          | A separate snapshot table: the chat is already what is kept and cut        |
| Restricted columns  | Refused when a port is saved, dry-run or published; also hidden on every product read            | Only at read time: the builder would learn at runtime, not while designing |

## Constraints

- Hand-written idempotent migrations; enum-free string columns as today.
- All text in `en.json` and `de.json`. One `changelog.d/` fragment per part. User docs updated.
- A hidden column is never named to someone who cannot see it.
- Verified live on the skaffold dev stack.

## Left to the builder

- Exact wording, component boundaries, notification timing beyond "7 days before".

## Review of the built round (2026-12-19)

A second outside review read this design against the edge cases. What it changed:

| Point                                           | Decision                                                                                                                                                                                                                                                                                   |
| ----------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| Expired approval                                | Already fails closed on every read (`consentEnded`); unchanged.                                                                                                                                                                                                                            |
| Approval and a new owning group                 | An approval holds for the team it was given to. A move moves the product's ports that ran as the old team (they did not follow before: a bug) and asks the owners again. Until they agree, the product pauses on that table (superseded by the [second review](2026-12-19-external-data-products-design.md#second-review-of-round-2-engineering): strict, Data reader alone never counts).                                         |
| Health against `recertify`                      | Health writes the certification state only from the state it was worked out from (compare and set): `recertify` > `suspended` > `active`.                                                                                                                                                  |
| Restricted columns in filters, joins, groupings | The SQL is described again as the owning group reads it (restricted columns hidden) and must still work. Chains: every step reads as its own owning group, restricted hidden. `SELECT *`: a port's output columns are fixed at publish, so a column restricted later never passes through. |
| Agent decisions                                 | Checked in the API, not left to the prompt: an agent never rejects; it approves only with a purpose, traced columns, no personal, sensitive or secret column in clear, rows for the owning group, and an end date within a year.                                                           |
| Chain length                                    | Counts the products above and below the port.                                                                                                                                                                                                                                              |
| Columns of several ports                        | The owner is asked about the columns of every live port reading the table.                                                                                                                                                                                                                 |
| Reader groups on the card                       | A line says groups added later get the columns masked as now, and are not asked about.                                                                                                                                                                                                     |
| Health down a chain                             | Causes carry down a chain ("via <product>"); a change of health walks down. Retiring a product walks down too.                                                                                                                                                                             |
| Reminders                                       | Already sent once (`remindedAt`, `sunsetRemindedAt`, cleared when the date moves).                                                                                                                                                                                                         |
| Certification outside                           | ODPS adds `classifyre.certificationReason`; MCP already gave state and reason. A major version needs certifying again when it becomes main, not while only served beside it.                                                                                                               |
| Mine                                            | The person's own first (owner, steward, then team); the dashboard shows a few.                                                                                                                                                                                                             |
| Undo after a reload                             | The snapshot holds definitions only, never rows. The state right after the change is kept too: when the page no longer shows it, undo asks before overwriting.                                                                                                                             |
