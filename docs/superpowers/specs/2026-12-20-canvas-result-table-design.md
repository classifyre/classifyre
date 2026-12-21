# Visual canvas: the result table

Date: 2026-12-20 · Status: approved · Branch: `feat/data-products`
Related: [DP](../../prd/DP-data-products.md), [visual schema](../../prd/visual-schema/README.md),
[design-first Data Products](2026-12-17-data-products-design-first-design.md)

## Intent

Today the canvas shows only the tables a query reads. What the query *returns* is
seen below the canvas, in Review, after a round trip to the server. People who
design a Data Product think the other way round: "readers need region, deal count
and revenue per month", then look for where that comes from.

The canvas gets one **result table** that is always there and cannot be deleted:
what the query returns. You can start from it (name the columns you need, describe
them, say their type, give example values, or tell the assistant) and let tables
you pull in fill it. Or you can start from the data (pull tables in, or let the
assistant do it), and the result fills itself so you trim it. A ~20-row preview
runs right from the canvas.

It is a feature of the shared visual canvas, not of Data Products. The Query data
workbench gets it too. For a Data Product the result table is a **promise**
(checked before publishing, its descriptions become the contract). In Query data
it is a **sketch** (shapes the query, nothing is checked).

The UI will be reviewed by people and used daily: it has to be obvious without
docs.

## Goals, non-goals, anti-goals

- Goal: one result table per canvas, always present, read in the same visual
  language as the table cards (flat, 4px frames, square, mono caps headers).
- Goal: both starts (result-first, data-first) end in the same place.
- Goal: grouping, counts and calculations reachable from the result table
  without writing SQL; anything beyond that is written in SQL and still shown.
- Goal: a 20-row preview from the canvas, with the viewer's own rights (masks
  show as the viewer gets them).
- Goal: the assistant sees and edits the result table.
- Goal: descriptions, expected types and glossary terms written on the result
  table reach the published port's contract, the catalog, the SQL gateway and MCP.
- Non-goal: subquery, CTE or UNION boxes on the canvas. Window functions as
  canvas operations.
- Non-goal: a new query engine, a new preview endpoint, a migration.
- Anti-goal: anything typed about a column (name, description, type, examples)
  silently thrown away by a canvas action or by typed SQL.
- Anti-goal: a builder that makes the simple case (pick tables, pick columns)
  slower than today.
- Anti-goal: preview that runs a query on every keystroke.

## Approaches

Where the result lives in the query model:

1. **An overlay on the existing model (chosen).** The SQL still comes from the
   kept columns, renames, calculated columns (`extras.select`), filters,
   grouping and tail, as today. The spec gets a `result` section that holds
   only what SQL cannot: column order, descriptions, expected types, example
   values, glossary terms, and columns declared but not linked yet. A result
   column is linked to the query's output **by output name**. Typed SQL keeps
   round-tripping through `sql-to-spec` unchanged; nothing to migrate (no
   `result` = every output column, in today's order).
2. The result as the source of truth: generate the SQL from result columns.
   Rewrites the generator and `sql-to-spec`, breaks every stored spec. Rejected.
3. A separate "contract" object next to the spec, outside the canvas. Two
   things to keep in step, and the canvas still shows no output. Rejected.

Where the preview runs:

1. **The existing query runs (`startQuery` → `waitForRun` → `fetchRows`) with a
   limit of 20 (chosen).** Same path as "Try it", viewer's rights.
2. A new server preview endpoint. Nothing it would add. Rejected.

## What people see

```
 ┌ DEALS ──────────┐                      ┌ RESULT · 4 columns ──── ▶ Preview ┐
 │ ☑ region        │──┐                   │ region      TEXT   ← deals.region  │
 │ ☐ amount_eur    │  │  joins            │ deal_count  INT    Σ count rows    │
 │ ☐ stage         │  ├─────────────────▶ │ revenue     NUM    Σ sum amount_eur│
 └─────────────────┘  │                   │ margin_pct  NUM    ⚠ needs a source│
 ┌ REGIONS ────────┐  │                   │ + Add column                        │
 │ ...             │──┘                   │ Filter · Sort · Limit 100 · Distinct│
 └─────────────────┘                      └─────────────────────────────────────┘
 ─────────────────────────────────────────────────────────────────────────────────
  PREVIEW · 20 rows · run 12s ago (out of date: Run again)     [result ▾]  [×]
  region | deal_count | revenue | ...
```

### The result table (canvas node)

- Always on the canvas, cannot be selected for delete, removed, hidden or
  collapsed away. It sits right of the tables by default; it can be moved (its
  position is saved). Distinct header ("RESULT", a different frame colour).
- One row per output column, in output order: name, actual type (from the
  catalog or the last describe), and where it comes from:
  - `← deals.region` linked to a source column (shown as an edge from that
    column's handle to the result row);
  - `Σ sum of amount_eur`, `Σ count rows`, `Σ count distinct …` for a
    recognised aggregate;
  - `ƒ formula` for any other calculated column (SQL text in a tooltip);
  - `⚠ needs a source` for a declared column that nothing feeds yet (dashed
    row, amber);
  - `from SQL` when the SQL is typed and the canvas cannot stand for it.
- An expected type that does not match the actual type shows the row amber
  ("expected a number, is TEXT").
- A description shows as a second muted line under the name (truncated; full
  in the inspector).
- Rows can be reordered by dragging; the order is the SELECT order.
- Footer: **+ Add column** (inline entry: type a name, Enter adds another; a
  pasted list of names, one per line or comma separated, adds them all), and a
  line of chips for the whole result: **Filter**, **Sort**, **Limit**,
  **Distinct**. A tail the builder cannot read (e.g. `HAVING`) shows as one
  "kept as written" chip, as the SQL tab does today.
- Header actions: **Preview** (opens the preview dock), **Link columns** (runs
  the linker again), and, when the assistant is on and something needs a
  source, **Fill with AI**.
- Context menu on a row: Rename, Describe…, Calculate ▸ (Count rows, Count
  distinct ▸ column, Sum/Average/Min/Max ▸ column, Formula…), Link to ▸ (columns
  on the canvas), Unlink, Remove from result.
- Empty result and no tables: the node shows two starts in its body: "Add the
  columns you need" (focuses Add column) and "or drag tables in from the
  catalog" (and "Describe it to the assistant" when AI is on).

### The column inspector

Selecting a result row opens the existing Properties panel on the result
column: name, description (multi-line), expected type (Any, Text, Whole number,
Decimal number, Date, Date & time, Yes/no), example values (up to 5 chips),
glossary term (existing term picker), source (link picker over canvas columns,
or the calculation), and Remove. In a Data Product the panel says these go into
the contract readers and agents see.

### Two starts, one rule

- **Result empty:** tables you add fill it the way checkboxes do today (the
  picked columns become result rows). You trim by unchecking columns or removing
  rows.
- **Result has columns:** adding a table adds no rows. The linker tries to feed
  the rows that need a source. Checking a column on a table still adds a row.

Rows are **declared** (someone typed or edited something about them: name,
description, type, examples, term, or they came from the assistant) or
**picked** (they exist only because a column is checked). Unchecking or unlinking
a picked row removes it; unlinking a declared row keeps it as "needs a source".
Removing any row is explicit (Remove from result) and undoable.

### The linker

A pure function over the result rows that need a source and the columns of the
tables on the canvas:

- exact name match (case, `_`, `-`, spaces ignored), or the same glossary term:
  strong;
- a name that matches after common affixes (`_id`/`id`, plural/singular,
  `_name`, `_eur`/`_amount`…) or a declared example value: weak;
- an expected type that cannot hold the column's type: no match.

One strong candidate (or one weak and no strong): linked, and a toast says
"Linked 3 of 4 columns". Several equal candidates: the row shows a small
**Which one?** picker with them. None: stays "needs a source". It runs when
tables are added to a non-empty result and on **Link columns**; it never
changes a row that is already linked.

### Calculations and grouping

- Calculate writes an `extras.select` item (`sum(d.amount_eur) AS revenue`) and
  the row links to it by name. The first aggregate turns on "group by the other
  columns" (`groupByKept`); removing the last one the builder added turns it off.
  The result header says "Grouped by region, month" while grouped.
- Formula opens a small SQL editor (catalog autocomplete, aliases shown) for one
  expression; the row name is its output name.
- Recognised aggregates (`count(*)`, `count(distinct x)`, `sum|avg|min|max(x)`,
  one column, any case) display as Σ; everything else as ƒ.
- Filter on the result header picks any column of any table on the canvas and
  opens the existing filter popover for it. Sort and Limit write the tail
  (`ORDER BY … LIMIT n`); a tail with anything else stays "kept as written".

### Preview dock

- A dock at the bottom of the canvas frame (resizable, closable), opened by
  **Preview** on the result table or **Peek rows** on a table card's context
  menu. A select in its header switches between the result and the tables on
  the canvas.
- Runs `SELECT * FROM (<sql>) AS preview LIMIT 20` for the result, `SELECT
  <kept or all columns> FROM <table> LIMIT 20` for a table, through the
  existing query runs, with the viewer's rights. Masked values show masked.
- Runs when opened and on **Run again**; never by itself afterwards. When the
  SQL changed since the run, the header says "out of date" and **Run again** is
  primary. A run in flight is abandoned when another starts.
- Errors show inline in the dock with the engine's message.
- Column headers show the result description as a tooltip.
- Without read access to rows: the dock says so (the builder sees columns, never
  rows, as today).

### Typed SQL

Typed SQL the canvas can read: the result table follows it (order from SELECT,
rows matched by name; declared rows with no output stay "needs a source"; picked
rows of names gone are dropped). Typed SQL the canvas cannot read (WITH, UNION,
…): the result rows are the described columns (Data Products: the preview
endpoint's columns; Query data: the last run's columns), marked "from SQL",
names read-only; description, type, examples and term stay editable, because
they go by name.

### Assistant

- Context: the result rows (name, description, expected type, examples, term,
  source text or "needs a source") and the list of names that need a source.
- New UI action `set_result`: `{ columns: [{ name, description?, type?,
  examples?, term? }], remove?: [names] }`. Merges by name, never drops rows not
  named in `remove`; rows it adds are declared. Undo works through the existing
  canvas snapshot (the result is part of the spec).
- The assistant links columns by `set_sql` with SQL that names outputs after the
  result rows; rows link by name.
- **Fill with AI** sends a prompt naming the rows that need a source with their
  descriptions and expected types.
- Starter prompts on an empty canvas include "I need these columns: …".

## Data Products: the promise

- The draft saves the spec, result included (no API change beyond the schema).
- The preview (`POST …/preview`) and publishing read the result from the draft
  spec (preview: from the request) and add problems:
  - "`margin_pct` has no source yet." for each declared row with no output;
  - "`revenue` should be a number but is TEXT." for an expected type the
    described type does not fit (type families: text, whole number, decimal,
    date, timestamp, boolean; whole fits decimal; Any fits all).
  Publishing is refused while any are left (same path as other problems).
- On publish, for every result row with a description, a business name or a
  term, the backing asset's column note (`AssetColumnAnnotation`) gets them
  (other fields of the note untouched; rows without such values leave notes
  alone). The ODCS contract, the catalog, MCP and the SQL gateway already read
  those notes.
- Review lists each column's description next to its type and mask floor.
- An existing product without a `result` behaves as today; its result table
  shows its output as picked rows.

## Query data: the sketch

- The workbench canvas shows the same result table and dock. No checks, no
  publishing. The result is saved with the workbench spec wherever the spec is
  saved today.

## Constraints

- Shared code in `apps/web/components/visual-schema` (node, linker, inspector,
  dock) and `packages/schemas/src/visual-query.ts` (schema, ordering,
  diagnostics). The adapter (`VisualSchemaAdapter`) gets optional result
  operations and a capability (`result: "promise" | "sketch" | null`); without
  them the canvas behaves exactly as today (visual schema elsewhere, e.g.
  Discover, does not show a result).
- `visual-query.ts` must stay loadable by Node type-stripping (no extension-less
  relative imports).
- Generator: with a `result`, SELECT items come in result order; declared rows
  without a source give a `warning` diagnostic `unlinked_result_column` and are
  not in the SQL. Without a `result`, output is byte-identical to today.
- `sql-to-spec` keeps `result` across a re-read (as it keeps other non-SQL keys).
- Limits: 200 result columns, 5 examples of 200 chars, 2,000-char descriptions.
- Flat frames, square nodes, toolbar rows as elsewhere; every string in EN and DE.
- Tests: unit tests next to the code (generator ordering, linker, aggregate
  recogniser, tail read/write, API problems and annotation writes); a Playwright
  check of the result table on the stack.
- Release notes fragment in `changelog.d/`; user docs in
  `apps/documentation/docs/visual-schema.mdx` and `data-products/`.

## Left to the builder (my calls, can be revisited)

- Exact affix list of the linker; colours; dock default height (240px); where
  the result node is placed when first shown (right of the right-most table,
  vertically centred).
- Picked → declared promotion happens on the first edit of name, description,
  type, examples or term.
- The `[result ▾]` switch in the dock lists tables by alias.
- A source column feeds at most one result row by a direct link (the model
  keeps one output name per kept column). Linking it to a second row moves it;
  the same column twice is a formula (`d.region AS area`).
- The data-product preview request carries the declared result columns
  (`result` on `PreviewOutputPortDto`); publishing reads them from the draft.
