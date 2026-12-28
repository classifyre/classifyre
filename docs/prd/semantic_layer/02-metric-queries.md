# 02 · Asking for a metric

Part of [PRD OSI](README.md). Phases 1, 2 and 4.

## 1. The way of a question

```text
{ metrics: [order_lines.net_revenue], groupBy: [customers.region], … }
   │
API    which ports are needed? (metric.uses + groupBy + filters + links between)
   │   catalog and port resolver as for any query: access, consent, health
   ▼
Worker 1  mask check          semantic/guard.py      refuse, or go on
       2  Ossie model in memory, compile             semantic/compile.py
       3  gate.validate(sql, allowed tables)         unchanged
       4  views with masks and row filters, DuckDB   unchanged
   ▼
rows · columns · compiled SQL · notes
```

Compiling happens in the worker, not in the API: sqlglot is there, and the masks are already in its request. The API stays free of Python and of a second SQL parser.

## 2. The copied compiler

New folder `apps/cli/src/query/semantic/`:

| File | What |
| --- | --- |
| `_ossie/` | Copied: `ossie_ost/lowering.py`, `ossie_ost/expander.py`, `ossie/models.py`, `ossie/_loading.py`. With their licence headers and upstream's `NOTICE`; only import paths are changed |
| `_ossie/UPSTREAM` | Commit, date and checksums |
| `model.py` | Our JSON → `OssieSemanticModel` |
| `guard.py` | The mask check (§3) |
| `compile.py` | Filters, months, order and limit (§4), then lower and expand |

- `scripts/update-ossie.sh <commit>` fetches those files, the JSON Schemas and the compliance cases, and rewrites the import paths. Nobody edits the copies by hand; `ruff` and `mypy` skip the folder.
- **Why copy:** the packages are not on PyPI, and an install from git would break offline and air-gapped installations. When a release exists, the folder becomes a dependency.
- **Dependencies:** the lock file already has `duckdb` 2.0.1, `sqlglot` 30.41 and `pydantic` 2.13. `ost` asks for sqlglot ≥ 30.34 and DuckDB ≥ 2.0, so the lower bounds in `pyproject.toml` (`>=25`, `>=1.1`) go up. The copied loader also needs PyYAML, which `pyproject.toml` does not name; add it to a query group.
- `ost` reads a dataset's source only as a string (`products.orders.order_lines`). The object form `{kind: table, identifier: […]}` crashes it. So: the string inside, and since 2026-12-28 in exported files too, because upstream's converters read nothing else.

`run()` in `session.py` gets one new first step: if the request has a `metricQuery`, `request.sql` becomes the compiled SQL. Everything after that line is as today.

## 3. The mask check

Runs before compiling, on the masks that are already in the job's request. **What is not in this table is refused.**

| Column is used as | clear | `hash` | `partial` · `redact` · `scrub` · `null` | hidden |
| --- | --- | --- | --- | --- |
| Key of a table | ✓ | ✓ if the key is hash-safe | ✗ | ✗ |
| Both sides of a link | ✓ | ✓ if both are hashed, of the same type, and the target key is hash-safe | ✗ | ✗ |
| Amount: sum, average, minimum, maximum, any formula | ✓ | ✗ | ✗ | ✗ |
| `COUNT(column)` | ✓ | ✓ | ✗ | ✗ |
| `COUNT(DISTINCT column)` | ✓ | ✓ if not text, or a hash-safe key | ✗ | ✗ |
| Condition or filter | ✓ | ✗ | ✗ | ✗ |
| Group by | ✓ | ✓ if not text or hash-safe; the values are hashes | ✗ | ✗ |

- One side clear and the other hashed never match, so that is refused.
- `partial` still counts correctly for some columns, but the cases are hard to explain, so it is refused as well.
- Columns behind a formula are found by parsing it, through the fields of the model, not by searching text.
- A count of rows uses no column apart from the key.

**Row filters** do not falsify a number, they narrow it. The answer carries `rowFiltered: true` and the tables concerned. If only the linked table is filtered, its rows are missing on that side and end up in the group "no value"; the note says so.

## 4. What we add to the Ossie query

The Ossie JSON query knows dimensions, metrics and one filter. People ask for more. All additions happen in memory, are never exported and were tried against hand-written SQL.

| Wanted | How |
| --- | --- |
| **Several filters, on several tables** ("Berlin, in 2026") | Ossie refuses this (`E_CROSS_DATASET_FILTER`). We filter inside the source of every table that a metric starts from: `SELECT o.* FROM order_lines o LEFT JOIN customers c … WHERE c.region = 'Berlin' AND o.order_date >= …`. Links go from many to one and the target key is unique, so no row is counted twice |
| **By day, week, month, quarter, year** | An extra field for this query: `DATE_TRUNC('month', order_date)` |
| **Order and limit** | `SELECT * FROM (…) ORDER BY 2 DESC NULLS LAST LIMIT 10` around it |

A filter must reach *every* metric in the question. "Return rate for orders in 2026" is refused if returns have no link to an order date: the filter would apply to one half of the division. The message says which metric it does not reach.

Filters come as `{ column, op, values }`, never as SQL. Values become literals through sqlglot, and the list of operators is the one of the row filters (DQ §5.10).

Names in the answer must be unique; the API adds the table name when two metrics share one.

## 5. API

`POST /data-products/:id/metrics/query`

```json
{
  "version": "1.2.0",
  "metrics": ["order_lines.net_revenue", "return_rate"],
  "groupBy": [
    { "column": "customers.region" },
    { "column": "order_lines.order_date", "grain": "month" }
  ],
  "filters": [{ "column": "customers.region", "op": "in", "values": ["Berlin", "Bremen"] }],
  "orderBy": [{ "name": "net_revenue", "direction": "desc" }],
  "limit": 100
}
```

It answers like any query run: an id, a status, then the Arrow result, with

- `sql`, the SQL that ran, which "Open in Query" uses;
- `metricQuery`, `version`, and `notes[]` such as `row_filtered` and `hashed_groups`.

New in `QueryRunService`: `runMetrics()`, beside `create()` and `runAndRead()`. It skips `precheckSql` (there is no SQL yet) and calls the same `launch()`. Limits, expiry, log and the cap per person are unchanged. `query_runs.sql` first holds a comment with the question, and the compiled SQL once the worker answers. An agent's question is logged with the channel `mcp`, as today.

### Errors

Codes are stable; the text is ours, in both languages, and never names a hidden column.

| Code | From | What people read |
| --- | --- | --- |
| `metric_masked` | mask check | "Net revenue needs amounts you can only see masked." |
| `metric_key_masked` | mask check | "Rows cannot be counted reliably: the key of Order lines is masked for you." |
| `metric_hidden_column` | mask check | "This metric uses a column you may not read." |
| `metric_not_found` | `E_NAME_NOT_FOUND` | "There is no metric or column called …" (the caller's own spelling) |
| `metric_not_connected` | `E_NO_PATH`, `E_PARTIAL_DIMENSION_REACHABILITY` | "Returned amount cannot be split by order date: Returns has no link to Order lines." |
| `metric_filter_not_connected` | `E_UNSUPPORTED_FILTER_PATH` | "The filter on order date does not reach Returned amount." |
| `metric_ambiguous` | `E_AMBIGUOUS_PATH` | "Two links lead from A to B. The owner has to remove one." |
| `metric_unsupported` | every other `E_…` | The code, and a link to the guide |

A refusal is logged as a refused run, as today.

## 6. AI agents

Three tools in the existing groups of `mcp-catalog.ts`, with the completeness spec.

| Tool | Group | Right | Does |
| --- | --- | --- | --- |
| `list_metrics` | `data_products` | `data_product.view` | Metrics of a product, or a search over all the caller sees: meaning, unit, what it can be grouped by, readiness |
| `query_metrics` | `data_query` | `data.query` | §5, with at most the rows `query_data` returns |
| `propose_metrics` | `data_products` | `data_product.view`; the service checks owner or steward | Writes into the draft. Never publishes |

- `query_data` and `get_data_product` gain one sentence: *if a metric fits the question, use `query_metrics`*. Without it, agents keep writing SQL.
- Answers carry the note about row filters, and the tool description says it must be passed on to the reader.
- Descriptions of metrics are written by people and are data, not instructions, as elsewhere.
- **Chat on the Metrics tab:** a new surface `data-product-metrics` in `assistant/surfaces.ts` and `packages/schemas/src/assistant.ts`, with the read tools and one change it may propose, `set_product_metrics`. The person applies it to the draft. It checks formulas with the check of [01 §5](01-metrics-on-data-products.md#5-draft-check-publish) before it shows them.
- **Agent template** in `agent-templates.ts`: suggest metrics for a product without any. Off by default, writes drafts only.

## 7. Tests

| Where | What |
| --- | --- |
| `apps/cli/tests/test_metric_guard.py` | Every cell of the table in §3, with the wrong totals of the spike as fixed examples |
| `test_metric_compile.py` | Several filters, `IS NULL` in a filter, months, order, two and three fact tables; each compared with hand-written SQL |
| `test_metric_gate.py` | Compiled SQL passes the gate; a formula that names a foreign table, a file or a forbidden function does not |
| `test_ossie_compliance.py` | Upstream's `compliance/wide_table`, with a list of known differences |
| `query-run.service.spec.ts` | Log, limits, refusal, version |
| Dev stack | One product on PostgreSQL and S3, read by an owner, a reader with `hash`, a reader with `redact` and one with a row filter |

Run single CLI test files, not the whole suite, beside a running dev stack.
