# DP — Governed Data Products (RFC-DP-001)

| Field          | Value                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                            |
| -------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| **ID**         | `DP` / `RFC-DP-001`                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                              |
| **Status**     | Phases 0 and 1 implemented; design-first flow, input consent and ODPS v1.1.0 / ODCS v3.2.0 implemented 2026-12-17 ([design](../superpowers/specs/2026-12-17-data-products-design-first-design.md)); safer consent, trust signals and safe breaking changes 2026-12-19 ([design](../superpowers/specs/2026-12-19-data-products-feedback-round-2-design.md)); external Data Products (tables built by dbt, Databricks, Spark) and strict consent after a team move 2026-12-19 ([design](../superpowers/specs/2026-12-19-external-data-products-design.md)); the canvas result table as the port's contract, checked at publish, descriptions into the column notes 2026-12-20 ([design](../superpowers/specs/2026-12-20-canvas-result-table-design.md)). Next: OpenLineage receiver, Python and materialized ports |
| **Supersedes** | [DQ §5.12 Shared datasets](DQ-data-query.md#512-shared-datasets-superseded-by-dp--governed-data-products), [DR · Data requests](DR-data-requests.md)                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                             |
| **Related**    | [DQ · Data query](DQ-data-query.md), [GOV · Governed data assets](GOV-governed-data-assets.md), [IAM · Access management](IAM-access-management.md)                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                              |

## 1. Overview

A **Governed Data Product** is a versioned, discoverable consumption package owned by a team and exposed in the top-level **Data Products** storefront. Each Data Product declares auto-derived **Input Ports** (upstream catalog tables or upstream Data Product Output Ports) and exposes `1..N` **Output Ports** uniformly addressed under the reserved `products` SQL namespace:

```sql
SELECT * FROM products.<product_slug>.<port_name>;
```

Every Output Port holds a 1:1 backing `Asset` (`sourceType = DATA_PRODUCT`) so existing data-plane governance (column policies, row filters, ODCS quality rules, column lineage, and audit/usage tracking) applies without duplicating governance tables.

## 2. Relational Model (§3)

Core workspace tables (`apps/api/prisma/schema.prisma`):

- `data_products` — Product metadata, slug, domain, owner/stewards, owning group (none while only proposed), lifecycle (`proposed` | `draft` | `active` | `deprecated` | `retired`), badge (`none` | `promoted` | `certified`), `certification_state` (`active` | `suspended` | `recertify`, while certified) with its reason, SemVer `current_version`, deterministic `health_status` rollup, `sql_gateway_open`; while deprecated `sunset_at`, `replacement_product_id` and `deprecation_note`.
- `data_product_output_ports` — `live_sql` ports linked 1:1 to `assets.id` (`backing_asset_id`, empty until first published), storing the SQL definition, the unpublished draft (canvas spec, SQL, inputs, version), auto-derived `inputs[]`, column lineage, revision, `is_required_for_health`, and `runtime_status`.
- `data_product_input_ports` — Auto-derived upstream table / upstream Output Port dependencies per Output Port, tracking live owning-group access (`owning_group_has_access`) and upstream owner block state (`is_blocked`).
- `data_product_blocks` — Product-level upstream owner blocks (`scope_type = 'asset' | 'source'`), persisting across Output Port edits and new port additions so blocks can never be bypassed.
- `data_product_input_consents` — One decision per product and input table: `not_required` | `auto_approved` | `pending` | `approved` | `rejected`, with who decided, when and why; what was approved (`approved_columns`, `approved_owning_group_id`), until when (`expires_at`), and a re-ask waiting on the owner (`pending_change`).
- `data_product_versions` — Immutable SemVer release snapshots (`ports_snapshot` + canonical Bitol ODPS v1.1.0 `odps_manifest`).
- `data_product_grants` — Unified group consumption grants (`data-reader`) compiled into IAM grants on every Output Port backing asset (never raw upstream sources; unmasked grants at product level are refused).
- `data_product_access_requests` — Consumer self-service access requests routed to the product owner and stewards.
- `data_product_glossary_terms` — Semantic glossary term bindings.

## 3. Input Ports, Strict-Floor Inheritance & Blocking (§4)

### 3.1 Input Port Auto-Derivation (§4.1)

- `live_sql` ports parse the SQL AST, enforce forbidden file/URL checks and source caps, detect cycles via DFS (`400`), reconcile `data_product_input_ports` (applying any active `data_product_blocks` to newly added inputs), write column-level `FLOW` lineage, and notify upstream owners (`data_product.input_linked` notification + domain event).
- The builder (`/data-products/:id/build`) draws a port on the workbench canvas from catalog assets, governed assets and other Data Products. Joins write the SQL; SQL edited by hand wins over the canvas. Tables on the canvas count as inputs, joined or not.

### 3.2 Input consent

- A table nobody owns needs no consent. A governed table is `auto_approved` when the person or the owning group answers for it; otherwise its owners are asked when somebody asks for approval or publishes, not while a draft is edited.
- A port is not published while an input is `pending` or `rejected`. Rejecting an approved input stops the live port.
- Consent lets the product read the table, masked as for an ordinary data reader. Nobody gets access to the table itself.
- The owner's request shows what they agree to: the product's purpose and team, its reader groups with their end dates, the columns of this table it uses with their masks (or that it cannot be traced to columns), and which rows the owning group sees. The reader groups are today's: the team may add more later without asking again, and they get the columns masked as now (the card says so). The columns are those of every live port of the product that reads the table, so an approval for one port never drops another port's columns.
- An owner approves until a date (at most two years) or until withdrawn. The product's team hears a week before it ends; once it ends, reads stop until the owner approves again.
- The owner is asked again only when the saved SQL uses a column of the table not approved yet, the owning group changes, or the approval ended. Filters, joins, descriptions and quality rules never ask again. What readers get while it waits depends on why:
  - new columns: readers keep the approved version; rejecting the change keeps the approval and blocks only the draft;
  - the approval ended: the product stops reading the table at once (fails closed);
  - another owning group: an approval holds for the team it was given to. Moving a product moves its ports that ran as the old team (a port given a team of its own keeps it) and asks the owners again; until they agree, the new team reads the table only if it may on its own, else the port is unavailable and says why.
- Requests and decisions are in the activity log, with the reason. MCP: `list_data_product_consent_requests`, `decide_data_product_consent`; the agent template "Data Product consent reviewer" approves masked use with a purpose and flags the rest. Whatever its instructions or the product's text say (the purpose is written by the team asking, so it is data, never instructions), the API checks an agent's decision itself (`AGENT_MAY_NOT_DECIDE`): an agent never says no; it approves only with a purpose, traced columns, no personal, sensitive or secret column in clear, rows for the owning group, and an end date within a year. Its decision is recorded as `user:<owner>@agent:<id>`.
- **Restricted columns never reach a product.** A port is refused when an output column comes from a `restrict` column, or when a column cannot be traced and an input has restricted columns; a person who does not govern the table is not told the column's name. Filtering, joining or grouping on one is refused too, since the rows would tell its values: the SQL is described a second time as the owning group reads it, without restricted columns, and must still work. On every read, an owning group reads restricted columns hidden, even on a table it owns, at every step of a chain. A port's output columns are fixed when it is published, so a column restricted later is not passed on; the port then fails closed if its SQL names it.

### 3.3 Strict-Floor Mask & Row-Filter Inheritance (§4.2)

- Output Ports execute under their owning group (`DEFINER`), re-verifying its live read access, or the consent given to the product, on every read.
- Each output column inherits `MAX_SEVERITY` classification and mask floor from its contributing upstream columns (transitively across chained Data Products). Explicit policies on an Output Port may only raise protection — lowering an inherited floor is rejected (`403 INHERITED_FLOOR`), even for Tenant Admins.
- Any upstream table or source owner/steward may **Block** a consuming Data Product at any time. Blocking persists in `data_product_blocks` and marks all matching Input Ports blocked; reads fail closed (`output_port_blocked`) across Web SQL, SQL Gateway, Exports, and MCP.
- Reads through chained Data Products log audit events transitively for every upstream table in the chain.
- A chain of Data Products (this one included) is warned about from 3 products and refused above 5: every query reads the whole chain. The chain counts the products a port reads and those built on it, so changing a product in the middle cannot make a chain below it too long.

## 3a. Built by a workflow

`build_kind` is `live_sql`, `workflow` or `external`, the same for all ports of a product and fixed once it exists.

- **The link.** A port of a `workflow` product stores `workflow_id` and `workflow_output`. There is no foreign key: a workflow with linked ports cannot be deleted, and the services say which products hold it.
- **The table decides, not the request.** The API looks up which workflow made a table (`WorkflowPortsService.behind`). An `external` port on a result of a workflow is linked to it like any other and follows the same rules; ports from before this are linked by a migration.
- **Before the first run** the port has no table and says that it waits.
- **One product per workflow.** A product may take tables of several workflows; a workflow builds one product, so it is clear whose approvals and rules hold for its next run. A second product is refused with 409 (`apps/api/src/data-products/workflow-ports.service.ts`) until the first is retired. The row of the workflow is locked while the link is written, so two requests at once cannot both win, and a retired product that comes back is checked again. Where an installation has two from before, the older one holds the workflow and both keep working. Lists show a taken workflow with the product that has it; the name only to people who may see it.
- **Several ports at once.** With `publish: false` a port is added without going live. The form adds all chosen tables this way, then publishes those that are built in one version; the rest wait for their first run.
- **After a run is published**, `WorkflowPublisher` calls `DataProductsService.fillWaitingPorts`. It gives the port its table and every column that is not restricted. From then on it is an `external_table` port like any other: contract, drift check, lineage, masks and approvals are the same code. An hourly job repeats this, so a missed call heals.
- **Publish when the first run succeeds** stores who asked in `publish_as`. The port is published with the rights that person has at that moment, tried once. A failure is kept in `publish_held`, shown on the port and sent to the owner and to that person.
- **A published port keeps its table.** Its columns can change, the table cannot: that is another port.
- **Which workflow** builds a table, its name and its id, is shown only to people who may see workflows. Notifications do not name it.
- **Results of workflows are not offered under "Built elsewhere"**, so each has one way to be shared.

## 4. Deterministic Health & Certification Gate (§5)

### 4.1 Health State Machine (§5.1)

Computed deterministically (never manually edited) whenever product/port definitions change, Input Ports are blocked/unblocked, ODCS quality runs finish, or owning-group IAM grants change:

1. `lifecycle_status = 'retired'` → `retired`
2. Any required port has a blocked Input Port (or active product block) → `blocked`
3. Any required port has `owning_group_has_access = false` or a deleted source → `unavailable`
4. Any port has failing ODCS quality checks, a required governed input has an open quality issue (freshness is a rule kind, so a stale table counts), an optional port is blocked/unavailable, or `lifecycle_status = 'deprecated'` → `degraded`; `health_summary.causes[]` names the upstream table and rule. This carries down a chain: a product built on one that is not healthy is degraded with the same causes ("via <product>"), and a change of health or causes works out the products below it
5. Otherwise → `healthy`

### 4.2 Certification Gate (§5.2)

Transitioning badge to `certified` (requires `data_product.certify`) passes only when:

1. Named Product Owner is assigned.
2. Non-empty business purpose description is present.
3. At least one Output Port exists.
4. `health_status === 'healthy'`.
5. Every Output Port has verified Input Port lineage.
6. With the workspace setting "Certified products use governed inputs only": every input table has an owner or steward.

While certified, the badge decays by itself: health other than `healthy` → `suspended` (back to `active` when health recovers); a new major version made main (not when it is only served beside the main one), or a new input nobody governs → `recertify`, which only `data_product.certify` clears by certifying again through the gate. Precedence `recertify` > `suspended` > `active`: health moves the state only from the state it was worked out from, so it never clears a `recertify` that landed meanwhile. The ODPS export carries `classifyre.certificationState` and `classifyre.certificationReason`; MCP gives `certification`.

### 4.3 Deprecation and versions

- Deprecating needs an end date (future, at most two years); a replacement product and a note are optional. Reader groups and the owners of products built on it hear at once and a week before; at the end date an hourly job retires it. The end date shows on the storefront, the product page, SQL connections, MCP and the ODPS export (`deprecated: true`, `classifyre.sunsetAt`, `classifyre.replacedBy`).
- A breaking change never moves readers by itself: it is published beside the main version (`<port>_v2_0_0`) until the owner makes it main. Readers and downstream teams hear when the main version changes.
- `GET /data-products/:id/consumers` (owners, stewards, managers): products built on it, SQL connections that read it and MCP readers, over 30 days. Shown when publishing a breaking version, deprecating or retiring, and in the Versions tab.

## 5. IAM, Events, MCP & Standards (§7–§9)

- **Capabilities**: `data_product.view`, `data_product.publish`, `data_product.manage`, `data_product.certify`; role **Data product publisher**.
- **Domain / Webhook events (§8.3)**: `data_product.created`, `data_product.proposed`, `data_product.claimed`, `data_product.consent_requested`, `data_product.consent_decided`, `data_product.version_published`, `data_product.main_version_changed`, `data_product.certified`, `data_product.certification_changed`, `data_product.deprecated`, `data_product.retired`, `data_product.output_port_added`, `data_product.output_port_updated`, `data_product.input_linked`, `data_product.input_blocked`, `data_product.input_unblocked`, `data_product.health_changed`, `data_product.access_requested`, `data_product.access_granted`.
- **MCP tools (§8.2)**: `list_data_products`, `get_data_product`, `list_data_product_uses`, `preview_data_product_port`, `create_data_product`, `add_data_product_output_port`, `request_data_product_access`, `export_data_product_odps`, `list_data_product_consent_requests`, `decide_data_product_consent`.
- **In people's pages**: the dashboard's "Waiting on you" lists consent requests with the owner's card; "Your Data Products" (Mine) lists the products a person owns, stewards or whose owning group they are in, their own first (owner, steward, then team), the ones needing attention on top, at most a few on the dashboard; the storefront has a Mine filter. Agents scoped to what their owner governs also act on events about those products.
- **Proposing**: anyone with `data_product.view` may propose a product; a group that may publish claims it.
- **Bitol ODPS v1.1.0 and ODCS v3.2.0 (§9)**: `GET /data-products/:id/odps` and `POST /data-products/import-odps` (dry-run & apply with live strict-floor recomputation), checked against the official JSON Schemas; `GET /data-products/:id/bundle` has the product file and one contract per port in a ZIP.
- **Not now** (2026-12-19): `executionMode` / `protocol` fields on ports (add them when a second mode lands); approvals scoped to particular reader groups; row filters per reader group on a port.
- **Phase 2 / Phase 3 follow-ups**: Product-scoped MCP bearer tokens (`scoped_data_product_ids[]`), dbt models, materialized Parquet/Delta Output Ports, and external Delta Sharing delivery ports.
