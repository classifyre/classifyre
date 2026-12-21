# Data Products: design-first flow, input consent, current standards

Status: approved 2026-12-17. Source: `docs/prd/DP_data_poroduct_feedback.md` (phases 1 and 2).
Extends `docs/prd/DP-data-products.md`.

## Why

Two flows lead to the same result today: a data request, and a data product. Keep one. Work starts as a
data product draft, anyone can propose one, owners of governed assets decide before their table is used,
and exports follow the current Bitol standards.

## Approaches

Where the consent check sits:

1. **Consent alone lets the product read the table (chosen).** One request to one owner. The product reads the
   table as an ordinary data reader (masks apply), only through that product. Nobody gets the table itself.
2. Consent plus the owning group's own read access. Stricter, but the same owner is asked twice. Rejected.

Where the draft lives:

1. **On the data product's output port (chosen).** A port without a backing asset is a placeholder. One model.
2. Keep the data request model under a new name. Rejected: it is the second flow we are removing.

## Behaviour

**Inputs.** Three kinds: catalog asset (nobody owns it), governed asset (it or its source has an owner),
data product output port.

**Consent**, one decision per product and input table:

| Status | When | Reason recorded |
| --- | --- | --- |
| `not_required` | Nobody owns the asset | Ungoverned: the owning group's own read access applies |
| `auto_approved` | The person adding it, or the product's owning group, is owner, steward or custodian of the asset or its source; for a port, the owner, a steward or the owning group of the upstream product | Who holds which role |
| `pending` | Anything else | Whose decision it waits for |
| `approved` / `rejected` | An owner or steward (or `asset.govern`) decided | Who, when, note |

- Blocking stays: it stops reads at once, also after approval.
- Custodians are auto-approved but do not decide on other teams' requests.
- Every decision, automatic ones too, goes to the activity log of the product and of the asset, and is a domain event.
- Publishing a port waits until none of its inputs is pending or rejected. A live port whose edit adds a pending
  input keeps serving its current version; the edit is refused until approved.
- Inputs in place before the upgrade are recorded as `approved` ("in use before consent was introduced").
- A builder without read access sees columns, never rows.

**Lifecycle.** `proposed`, `draft`, `active`, `deprecated`, `retired`. Anyone with `data_product.view` may propose.
A member of a group holding `data_product.publish` claims a proposal, sets the owning group, and it becomes `draft`.

**Builder.** The workbench's visual schema, one canvas per output port, saved on the port. The list has Catalog,
Governed and Data Products groups, each table with its consent state. Joins write the SQL; hand-edited SQL wins and
its tables become the inputs. Inputs may also just be added and saved. Port type is `live_sql` only.

**Connect.** One window for sources, assets and products: SQL and MCP.

**Standards.** ODPS v1.1.0 and ODCS v3.2.0, schema-valid, exported separately or as one ZIP, tested against the
vendored official schemas. The official schemas win over the samples in the feedback, which do not validate.

**Data requests.** Removed: UI, API, MCP tools, events, case kind, docs. Open requests become proposed products with
one placeholder port carrying the canvas and SQL. Closed requests, deliveries and pinned comments are deleted.

## Not now

dbt, Python and materialized ports, side-by-side major versions, certification suspension, consumers tab.
