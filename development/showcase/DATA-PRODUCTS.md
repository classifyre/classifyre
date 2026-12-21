# Data Products workspace (`data-products`)

Bergfeld Outdoor, an outdoor retailer with nine shops in four countries and a web
shop, serves its numbers as Data Products. The workspace has every Data Product
feature in the state a real company would have it in: products that are fine,
products that are waiting for approval, products that broke, products that were
replaced. It is built by `setup/dataproducts.py` from the data in
`seed/dataproducts.py` and the dbt project `seed/dbt/bergfeld`.

## The systems

| Source | Kind | What is in it |
| --- | --- | --- |
| Commerce | PostgreSQL `dp_commerce` | `shop`: customers (birth date restricted), orders, order lines, products, stores. `staging`, `marts`: built by dbt |
| Support desk | PostgreSQL `dp_support` | tickets, with what the customer wrote (scrubbed) |
| Payments | Iceberg | payments (card number restricted, IBAN last four), refunds |
| Supply chain | Iceberg | stock levels (one warehouse counts negative stock), purchase orders |
| Marketing events | Parquet and CSV on S3 (B2) | web sessions (e-mail hashed, IP hidden), ad spend, campaigns |

The dbt project builds `marts.daily_revenue` and `marts.customer_lifetime_value`
as materialized views (Classifyre traces their columns) and
`marts.store_scorecard` and `marts.weekly_category_sales` as tables (lineage
unknown, so they can be promoted but never certified).

## The scenarios, simple to complex

Each is one step of `setup/dataproducts.py`, run in this order.

| Step | Products | What it shows |
| --- | --- | --- |
| `basics` | Product Catalog, Store Directory, Daily Store Sales | One table, one port. The custodian team needs no approval. Certified with a gate; Sales UK sees only UK rows (port row filter); a port quality rule |
| `consent` | Customer 360, Customer Contact List | A product on another team's data: the owner's Consent Reviewer agent approves it for 180 days, with a note. The privacy steward rejects the newsletter list, with a reason |
| `external` | Daily Revenue (dbt), Store Scorecard, Weekly Category Sales, Customer Lifetime Value | dbt marts published as External products. Lineage decides trust: a materialized view is certified, a table only promoted. The external auditor gets a grant that ends |
| `chain` | Regional Revenue | A product built on a product: the upstream owner approves |
| `versions` | Customer 360, Regional Revenue | 1.1.0 adds a table (its owner is asked again); 2.0.0 drops names and runs beside main at `main_v2_0_0`; 1.0.0 retired. A breaking main version sends the certificate to review |
| `multiport` | Marketing Attribution, Executive KPI Pack | Three ports from object storage, shop and payments, one optional. The board's KPI pack, three products deep |
| `health` | Inventory Health, Refund Monitor | A failing stock check: Degraded, certificate suspended. The payments owner blocks a product during an incident |
| `lifecycle_` | Weekly Sales (legacy), Black Friday 2026, Loyalty Segments | Deprecated with an end date and a replacement; retired; moved to another team (briefly Unavailable until its inputs are approved again) |
| `proposals` | Churn Risk Signals, Returns by Reason | An analyst without table access draws a product; a team claims one |
| `access` | Customer 360, Customer Lifetime Value | Access requests: approved for 180 days, denied, still pending |
| `odps` | Supplier On-Time Delivery | Imported from an ODPS file in Git (`setup/odps/`, dry run first); bundles exported to `out/` |
| `mcp` | Basket Affinity | An assistant over MCP lists, reads, exports and proposes a product with one person's rights |
| `drift` | Weekly Category Sales | dbt renames a column; after the nightly scan the External product stops serving (Unavailable) |
| `connections` | | Personal SQL connections scoped to products, for Metabase and the board pack |
| `check` | all | 48 assertions, each as the person it is about |

Before them: `create`, `sources` (scan), `govern` (roles, masks, grants,
certified tables), `ai` (the model for the canvas chat and agents) and `agents`
(Consent Reviewer, Proposal Triage). After them: `meaning` (glossary).

## The people

All in the `default` organization (`setup/iam.sh`), password `SHOWCASE_PASSWORD`.

| Person | Group | In this workspace |
| --- | --- | --- |
| felix.auer | commerce-analytics | builds the shop products |
| maja.lindqvist | marketing-analytics | Marketing Attribution, owner of the marketing events |
| tobias.hagen | supply-chain | Inventory Health, the ODPS import |
| clara.hofer | revenue-operations | Customer 360 |
| markus.ebner | group-controlling | Executive KPI Pack, owner of payments, blocks Refund Monitor |
| jakob.lindner | data-platform | runs dbt, publishes the marts |
| karin.schubert | commercial-data-owners | owner of the shop system's data |
| miriam.adler | privacy-office | steward of every personal source |
| david.okafor | customer-care | owner of the support desk |
| sofia.marino | procurement | owner of the supply data |
| ana.petrovic | bi-analysts | Metabase, proposals |
| vera.holzer | executive-office | reads the KPI pack |
| yusuf.demir | ai-enablement | assistants over MCP |
| ruth.keller | external-audit | reads Daily Revenue until her grant ends |
| erik.solberg | partner-nordicfreight | is refused customer data |
| oliver.grant | sales-uk | sees UK rows only |

## Build it on the dev stack

```bash
KEEP=1 ./seed.sh dataproducts         # data, then dbt build in the seed pod (KEEP for dbt.sh later)
setup/iam.sh                          # groups and people
./run.sh dataproducts.py              # all steps, about 25 minutes (five scans)
./run.sh dataproducts.py check        # the assertions only
```

`ai` and the agents need a model: `SHOWCASE_AI_KEY`, `SHOWCASE_AI_MODEL`,
`SHOWCASE_AI_URL` (OpenAI-compatible), or locally `DEEPINFRA_KEY` and `MODEL` in the
repository's `.env`. The key is stored in the workspace, never in these files.

`./dbt.sh run --select <model>` runs dbt again in the seed pod; `drift` uses it.
To undo the drift: `./dbt.sh run --select weekly_category_sales`, then rescan Commerce.

## Read it from outside

| Client | How |
| --- | --- |
| psql | `clients/dataproducts_sql.sh`: Ana's and Vera's connections, masks, pinned versions, refusals |
| Metabase | `clients/metabase.yaml` + `clients/metabase_setup.py`: query builder and native SQL on products, a dashboard (11 checks) |
| AI agent | `./run.sh ../clients/dataproducts_agent.py [person] ["question"]`: an open-weights model calls the MCP tools itself |

Products are addressed as `products.<slug>.<port>` in every client, pinned
versions as `products.<slug>.<port>_v<major>_<minor>_<patch>`. A product is read
over SQL only when it is open to SQL connections and so are its tables (their
owners open the sources in `connections`). Each `connections` run issues new
passwords to `out/dataproducts-connections.json` (ignored by git).

## Grow it

- **A product**: a new step (`make` → `add_port` → `publish_ports` → `decide` by
  the input owner), its name in the list at the bottom of the script, and what
  must hold in `check`. Helpers for versions, lifecycle, quality, certification
  and access are next to them.
- **A table**: rows under `postgres` (or `iceberg`, `parquet`) in
  `seed/dataproducts.py`, then `./seed.sh dataproducts` and
  `./run.sh dataproducts.py sources govern`.
- **A dbt model**: a file in `seed/dbt/bergfeld/models/marts`, then `./dbt.sh build`
  and a rescan of Commerce. Materialized views get column lineage; tables do not.
- **An ODPS file**: put it in `setup/odps/`; `odps` imports every file there.
