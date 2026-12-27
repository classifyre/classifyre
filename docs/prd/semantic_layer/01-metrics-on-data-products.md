# 01 · Metrics on Data Products

Part of [PRD OSI](README.md). Phases 2 and 3.

## 1. What a metric is

A metric is a named calculation over the output ports of one Data Product.

| Field | Example | Notes |
| --- | --- | --- |
| Name | `net_revenue` | `^[a-z][a-z0-9_]{0,62}$`, unique in the product. What tools and agents use |
| Label | Net revenue | What people see |
| Description | Net amount of all order lines, before returns | Needed to publish |
| Table | `order_lines` | Empty for a metric that combines several tables |
| Calculation | Sum of `net_amount` | Simple or formula, §2 |
| Unit and format | EUR, two decimals | Not in Ossie; exported under the vendor name `CLASSIFYRE` |
| Better when | higher, lower, neither | Ossie `desired_direction` |
| Meaning | the term Net revenue | A glossary term, optional |

## 2. Two ways to write a calculation

**Simple.** Pick an aggregation, a column and, if needed, conditions: *Sum of net amount, where status is paid*. Aggregations: sum, average, minimum, maximum, count of rows, count of different values. No SQL, and nothing to get wrong.

**Formula.** SQL in Ossie's portable dialect (`OSSIE_SQL_2026`), for everything else.

| Formula | Table |
| --- | --- |
| `SUM(net_amount) / COUNT(DISTINCT order_id)` | `order_lines` |
| `AGG(returns.returned_amount) / NULLIF(AGG(order_lines.net_revenue), 0)` | none |

A formula on one table names its columns without the table. A formula over several tables always writes `table.column`, and uses other metrics as `AGG(table.metric)`. A formula over several tables cannot use another one of its kind; that is a limit of the draft.

Simple calculations are stored as choices, not as SQL, so the form can always open them again. SQL is made from them when needed.

## 3. Keys and links

The compiler needs to know what one row is. Without it, joining would count rows twice.

**Key of a table.** The columns that identify one row. A table with metrics needs one, and so does every table a link points to.

- Suggested from the catalog when it knows the primary key (`isPrimaryKey`) and the port passes the column on unchanged.
- Otherwise the owner picks it.
- The check counts rows, different keys and empty keys. A key that is not unique or has empty values blocks publishing.
- For text keys it also counts after trimming and lower-casing, because that is what the `hash` mask does. If only this second count fails, the key is accepted, but marked **not safe when hashed**, and readers with a hashed key are refused.
- After publishing, the page offers a quality rule (`duplicateValues`, G-4) that keeps watching the key.

**Link between two tables.** From many to one: `order_lines.customer_id → customers.customer_id`. The target side must be the key of its table. Suggested from foreign keys in the catalog and from joins in the ports' own SQL.

Two ways to get from one table to another make a question ambiguous. The check names both and asks for one to be removed.

## 4. Stored as

One JSON document on the product, like `context` and `columns` today. The whole document belongs to one version, so tables of their own would add joins and no benefit.

```ts
interface ProductSemantics {
  tables: Record<PortId, {
    key: string[];
    keyChecked: { at: string; hashSafe: boolean } | null;
    timeColumn: string | null;            // first choice for "by month"
    columns: Record<string, { label?: string; description?: string; groupBy?: boolean }>;
    holds: { termKey: string; properties: Record<PropertyId, string> } | null; // 03 §5
  }>;
  links: { id: string; name: string; from: PortId; to: PortId;
           fromColumns: string[]; toColumns: string[];
           cardinality: 'many_to_one' | 'one_to_one' }[];
  metrics: {
    id: string; name: string; label: string; description: string;
    table: PortId | null;
    calculation:
      | { kind: 'simple'; aggregation: Aggregation; column: string | null; where: Condition[] }
      | { kind: 'formula'; sql: string };
    unit: string | null; format: 'number' | 'currency' | 'percent' | 'duration'; decimals: number;
    betterWhen: 'higher' | 'lower' | 'neither';
    termId: string | null;
    uses: { port: PortId; column: string; as: 'amount' | 'counted' | 'condition' | 'key' }[]; // from the check
  }[];
}
```

Ports are kept by id, so a renamed port breaks nothing.

**Migration** `<timestamp>_data_product_semantics` (idempotent, per workspace schema):

| Table | Column | For |
| --- | --- | --- |
| `data_products` | `semantics jsonb NOT NULL DEFAULT '{}'` | What readers get |
| `data_products` | `semantics_draft jsonb` | Unpublished work |
| `data_products` | `semantics_draft_version int NOT NULL DEFAULT 0` | A stale save is refused, as for ports |
| `data_product_versions` | `semantics_snapshot jsonb NOT NULL DEFAULT '{}'` | Metrics as they were |
| `query_runs` | `metric_query jsonb` | What was asked, beside the SQL that ran |

Limits: 200 metrics and 12 linked tables per product. Twelve is what the canvas and `VisualQuerySpec` allow today.

New pure module `data-products/product-semantics.ts` (parse, compare, version bump, readiness) with its spec. `data-products.service.ts` is already over 6,000 lines; the new endpoints get `product-semantics.service.ts`, and only `release()` changes there.

## 5. Draft, check, publish

1. **Draft.** Owner and stewards save as often as they like. Readers see nothing.
2. **Check.** Jobs in the query worker with the rights of the person who checks: *describe* for the formulas, then the key counts and one value per metric. Whoever sees a key or an amount only masked cannot check it, because a masked key would count wrong; the page says who can.

   What it looks at:

   - every name and column exists, every formula compiles and passes the gate;
   - keys are unique, links lead somewhere, no path is ambiguous;
   - each metric is calculated once, without grouping, so the owner sees a real value;
   - `uses` is filled in, so that later the API knows who can calculate what without starting a job.
3. **Publish.** Through the product's existing `release()`. Ports stay as they are, `semantics` is the change.

| Change | Version |
| --- | --- |
| Metric removed or renamed; calculation, unit, table key or link changed | **major** |
| Metric or link added | minor |
| Label, description, "better when", term | patch |

A major version behaves as today: it is served **next to** the main one until the owner makes it main, and a certified product needs to be certified again. `query_metrics` takes a `version`, and reads the kept ports (`order_lines_v1_0_0`) for an old one.

**A port changes.** Publishing a port that drops or retypes a column a metric uses lists those metrics in the dialog. The owner fixes them in the same release, or removes them. It cannot leave broken metrics behind.

**A port goes away or is blocked.** Its metrics say so. The others keep working.

## 6. Who may do what

No new right.

| Do | Needs |
| --- | --- |
| See that a metric exists, its label and description | see the product |
| See its calculation | also see every column in it (R5) |
| Get a number | read the ports it uses (`data.query`), and pass the mask check |
| Draft, check, publish | be owner or steward, or `data_product.publish`, as for ports |
| Export the numbers as a file | `data.export`, as for every query |

## 7. API

Under `/data-products/:id`. Validation in the service, fail closed (00 §8). DTOs are exported through `packages/api-client`.

| Route | Does |
| --- | --- |
| `GET /metrics?version=` | Published metrics with the caller's readiness (§8), tables, links, what can be grouped by |
| `GET /semantics/draft` · `PUT /semantics/draft` | The draft; `draftVersion` must match, else 409 |
| `POST /semantics/check` | Starts the check, returns the run |
| `POST /semantics/publish` | `{ bump?, makeMain?, previous?, summary }`, as for ports |
| `GET /semantics/suggestions` | Keys, links and first metrics (a count per table, a sum per amount column) |
| `POST /metrics/query` | [02 §5](02-metric-queries.md#5-api) |

Events: `data_product.metrics_published` for followers and webhooks. Audit: draft saves are product activity, publishing is a version.

## 8. Can I use this metric?

Worked out per person from `uses` and the catalog, without a job. The worker checks again when the query runs.

| State | Shown as | When |
| --- | --- | --- |
| `ready` | Ready | Everything it needs is readable |
| `ready_filtered` | Ready, for the rows you may read | A row filter applies to a table it uses |
| `refused` | Not with your access | A mask or hidden column would make it wrong; the reason is given |
| `no_access` | Request access | Not a reader of the port |
| `unavailable` | Not available now | Port blocked, retired, or consent missing |

If masks are the reason, there are two ways out, and the page names both: ask the owner for clear access, or let the owner publish an **aggregated port** (totals per month and region) whose columns are no longer personal. The second already works today.
