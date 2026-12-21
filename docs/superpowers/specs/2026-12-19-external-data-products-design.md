# External Data Products, and the second review of round 2

Date: 2026-12-19 · Status: implemented on `feat/data-products` · PRD: [DP](../../prd/DP-data-products.md)

## Intent

Teams already build their tables with dbt, Databricks, Spark or scheduled jobs.
Today a Data Product is only live SQL that Classifyre runs. An **external Data
Product** shares a table someone else builds, with the same governance: masks,
restrictions, owner approval, health, certification, one SQL address, audit.

A business review proposed this. It does not know our structure, so it was
read critically: reuse what exists (scanned sources, the lineage graph, the
port pipeline), and keep a clear distinction at creation.

## Goals, non-goals, anti-goals

- Goal: bind one scanned table, with an explicit column list, as a port; serve
  it live through the unchanged resolver (SQL gateway, MCP, Delta Sharing,
  exports, audit all come along).
- Goal: masks and restrict refusals through upstream lineage; drift detection;
  a certification check that the origin is known.
- Non-goal: building or scheduling the table; receiving OpenLineage events;
  non-SQL ports.
- Anti-goal: an external port as a way round restrictions (wrapping a
  `products.*` port, or a table built from a restricted column).

## Approaches

1. **A port that binds one table, generated SQL, unchanged pipeline** (chosen).
   `SELECT "a", "b" FROM <table>` is generated from the table and the columns
   and goes through describe, consent, row rules, restrict checks, masks,
   publish and the backing asset as any port. Only lineage and drift are new.
2. A separate "external product" entity with its own read path. Duplicates the
   resolver, gateway and audit; two governance code paths to keep equal.
3. Copy the table into Classifyre (materialize). Out of scope (storage, freshness,
   a second copy of personal data).

## Decisions

| Point | Decision |
| --- | --- |
| Distinction | `data_products.build_kind` `live_sql` \| `external`, chosen at creation in **Basics** ("How is it built?"), never changed. Every port of a product is built the same way; the API refuses the other kind. |
| Port model | Reuse `port_type`, new value `external_table`, plus `target_asset_id` (no FK: a dropped table reads "gone from the catalog"), `transformation_url`, `linked_asset_id`, `lineage_inputs`, `lineage_coverage`, `target_columns` (catalog types at publish). |
| Targets | A queryable catalog table, never a `products.*` port (no wrapping; live SQL may still chain on an external port). |
| Columns | Explicit, at least one; no `SELECT *`. A column the pipeline adds later is not shared until added. |
| Lineage | Our own `Edge` graph (FLOW asset→asset): FIELD mappings per column, DATASET edges for tables only, up to 5 hops, every edge (paged, no cap). Each column's upstreams are extended, so the existing strict floor and restrict checks apply unchanged. Coverage `column` (every contracted column mapped) / `table` / `none`. Between publishes lineage only grows: a rescan that loses an edge keeps its masks and refusals until the port is published again. |
| Lineage tables | Stored as `lineage_inputs`, **not** as Input Ports: no consent, no Block button, not on the upstream owner's Consuming card. They count for floors, restrict checks and health. |
| Consent | Only the owners of the built table. Upstream owners are not asked: the pipeline already copied their data, their say is over that pipeline. Their masks and restrictions still apply. (Disagrees with the business review.) |
| Restrict via lineage | A column from a restricted column is refused; an INDIRECT mapping (filter, join, group) on a restricted column refuses the port. Table-only lineage reaching restricted columns, or columns lineage does not explain next to an upstream with restricted columns, gives a warning. A steward restricting a column re-checks the external ports on that table at once. |
| Drift | On every scan (`quality.onScanFinished`) and on the worker tick: missing or retyped contracted columns (catalog type against catalog type, so DuckDB spellings give no false positives), a gone table, or a newly restricted upstream make the port Unavailable; recovery clears it. |
| Certification | Extra gate `external_lineage`: every live external port has column or table lineage; publishing a port with unknown lineage sets `recertify`. "Unknown" lineage does not block Standard use. (Disagrees with the review, which wanted it to block.) |
| Standards | ODPS: `classifyre.buildKind`, port `authoritativeDefinitions[{type: transformationImplementation}]`, `classifyre.targetTable`, `classifyre.columns`. ODCS `physicalType` `table` (external) / `view` (live). Import resolves the table by SQL name, else keeps a draft with a warning. |

## Second review of round 2 (engineering)

| Point | Decision |
| --- | --- |
| Port team vs. the consent row | A port always runs as its product's team. The API refuses another group ("move the Data Product"); a move carries every port; a migration aligns existing ports. |
| Pending consent after a move | Strict: tables whose approval was for the old team pause (`output_port_consent_pending`) until the owner agrees, even when the new team has Data reader access. Automatic approvals record their team too (`approved_owning_group_id`) and pause the same way. A governance basis (owner, steward, custodian, owning group) still approves automatically. Applied in the resolver and in the access refresh. A product moves only to a group the mover is in (or with `data_product.manage`). |
| Restricted columns in every clause | Already covered: the SQL is described again with restricted columns hidden, so the engine refuses any clause naming one. A CLI test runs DuckDB on such a view for SELECT, WHERE, HAVING, ORDER BY, a window `PARTITION BY`, `COUNT(DISTINCT)`, a CTE, CASE and a join. |
| Consent reviewer agent trigger | Checked live: the agent fires on `data_product.consent_requested` and approves with `decide_data_product_consent`. That tool needed `data_product.publish` over MCP, so a table owner who is not a publisher had no approve tool; it now needs `data_product.view`, as the REST route does (the service decides per table). |
| MCP certification | `list_data_products` and `get_data_product` return `certification.state` and `reason`; a spec asserts it. |

## Deferred

- An OpenLineage receiver and namespace aliases (custom connectors and lineage
  augmentation already write FLOW edges).
- SBOM / pipeline provenance attestations; CI pre-flight checks of a dbt model.
- Non-SQL ports (files, streams); a list of the tables that will pause in the
  **Move** dialog (it says that they pause, not which).

## Left to the builder

Wording, component boundaries, refresh cadence beyond "every scan and the
worker tick".
