# DP — Governed Data Products (RFC-DP-001)

| Field | Value |
| --- | --- |
| **ID** | `DP` / `RFC-DP-001` |
| **Status** | Phases 0 and 1 implemented; design-first flow, input consent and ODPS v1.1.0 / ODCS v3.2.0 implemented 2026-12-17 ([design](../superpowers/specs/2026-12-17-data-products-design-first-design.md)). Next: dbt, Python and materialized ports |
| **Supersedes** | [DQ §5.12 Shared datasets](DQ-data-query.md#512-shared-datasets-superseded-by-dp--governed-data-products), [DR · Data requests](DR-data-requests.md) |
| **Related** | [DQ · Data query](DQ-data-query.md), [GOV · Governed data assets](GOV-governed-data-assets.md), [IAM · Access management](IAM-access-management.md) |

## 1. Overview

A **Governed Data Product** is a versioned, discoverable consumption package owned by a team and exposed in the top-level **Data Products** storefront. Each Data Product declares auto-derived **Input Ports** (upstream catalog tables or upstream Data Product Output Ports) and exposes `1..N` **Output Ports** uniformly addressed under the reserved `products` SQL namespace:

```sql
SELECT * FROM products.<product_slug>.<port_name>;
```

Every Output Port holds a 1:1 backing `Asset` (`sourceType = DATA_PRODUCT`) so existing data-plane governance (column policies, row filters, ODCS quality rules, column lineage, and audit/usage tracking) applies without duplicating governance tables.

## 2. Relational Model (§3)

Core workspace tables (`apps/api/prisma/schema.prisma`):

- `data_products` — Product metadata, slug, domain, owner/stewards, owning group (none while only proposed), lifecycle (`proposed` | `draft` | `active` | `deprecated` | `retired`), badge (`none` | `promoted` | `certified`), SemVer `current_version`, deterministic `health_status` rollup, `sql_gateway_open`.
- `data_product_output_ports` — `live_sql` ports linked 1:1 to `assets.id` (`backing_asset_id`, empty until first published), storing the SQL definition, the unpublished draft (canvas spec, SQL, inputs, version), auto-derived `inputs[]`, column lineage, revision, `is_required_for_health`, and `runtime_status`.
- `data_product_input_ports` — Auto-derived upstream table / upstream Output Port dependencies per Output Port, tracking live owning-group access (`owning_group_has_access`) and upstream owner block state (`is_blocked`).
- `data_product_blocks` — Product-level upstream owner blocks (`scope_type = 'asset' | 'source'`), persisting across Output Port edits and new port additions so blocks can never be bypassed.
- `data_product_input_consents` — One decision per product and input table: `not_required` | `auto_approved` | `pending` | `approved` | `rejected`, with who decided, when and why.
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
- Requests and decisions are in the activity log, with the reason.

### 3.3 Strict-Floor Mask & Row-Filter Inheritance (§4.2)
- Output Ports execute under their owning group (`DEFINER`), re-verifying its live read access, or the consent given to the product, on every read.
- Each output column inherits `MAX_SEVERITY` classification and mask floor from its contributing upstream columns (transitively across chained Data Products). Explicit policies on an Output Port may only raise protection — lowering an inherited floor is rejected (`403 INHERITED_FLOOR`), even for Tenant Admins.
- Any upstream table or source owner/steward may **Block** a consuming Data Product at any time. Blocking persists in `data_product_blocks` and marks all matching Input Ports blocked; reads fail closed (`output_port_blocked`) across Web SQL, SQL Gateway, Exports, and MCP.
- Reads through chained Data Products log audit events transitively for every upstream table in the chain.

## 4. Deterministic Health & Certification Gate (§5)

### 4.1 Health State Machine (§5.1)
Computed deterministically (never manually edited) whenever product/port definitions change, Input Ports are blocked/unblocked, ODCS quality runs finish, or owning-group IAM grants change:

1. `lifecycle_status = 'retired'` → `retired`
2. Any required port has a blocked Input Port (or active product block) → `blocked`
3. Any required port has `owning_group_has_access = false` or a deleted source → `unavailable`
4. Any port has failing ODCS quality checks, an optional port is blocked/unavailable, or `lifecycle_status = 'deprecated'` → `degraded`
5. Otherwise → `healthy`

### 4.2 Certification Gate (§5.2)
Transitioning badge to `certified` (requires `data_product.certify`) passes only when:
1. Named Product Owner is assigned.
2. Non-empty business purpose description is present.
3. At least one Output Port exists.
4. `health_status === 'healthy'`.
5. Every Output Port has verified Input Port lineage.

## 5. IAM, Events, MCP & Standards (§7–§9)

- **Capabilities**: `data_product.view`, `data_product.publish`, `data_product.manage`, `data_product.certify`; role **Data product publisher**.
- **Domain / Webhook events (§8.3)**: `data_product.created`, `data_product.proposed`, `data_product.claimed`, `data_product.consent_requested`, `data_product.consent_decided`, `data_product.version_published`, `data_product.certified`, `data_product.retired`, `data_product.output_port_added`, `data_product.output_port_updated`, `data_product.input_linked`, `data_product.input_blocked`, `data_product.input_unblocked`, `data_product.health_changed`, `data_product.access_requested`, `data_product.access_granted`.
- **MCP tools (§8.2)**: `list_data_products`, `get_data_product`, `list_data_product_uses`, `preview_data_product_port`, `create_data_product`, `add_data_product_output_port`, `request_data_product_access`, `export_data_product_odps`.
- **Proposing**: anyone with `data_product.view` may propose a product; a group that may publish claims it.
- **Bitol ODPS v1.1.0 and ODCS v3.2.0 (§9)**: `GET /data-products/:id/odps` and `POST /data-products/import-odps` (dry-run & apply with live strict-floor recomputation), checked against the official JSON Schemas; `GET /data-products/:id/bundle` has the product file and one contract per port in a ZIP.
- **Phase 2 / Phase 3 follow-ups**: Product-scoped MCP bearer tokens (`scoped_data_product_ids[]`), dbt models and Python transformations, materialized Parquet/Delta Output Ports, and external Delta Sharing delivery ports.
