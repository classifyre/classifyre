# Canvas Result Table Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Give the shared visual canvas a permanent result table (what the query returns) that people can design first or let fill from tables, with calculations, a 20-row preview dock, assistant support, and for Data Products a checked contract whose descriptions reach the published port.

**Architecture:** The result is an overlay on the existing visual-query spec (`spec.result`): it stores order and what SQL cannot hold (descriptions, expected types, examples, terms, declared-but-unlinked columns). Rows link to the query's outputs by output name; SQL keeps coming from kept columns, renames and `extras`. Pure reducers in `visual-schema/lib` do all spec changes; the query store and adapter expose them; the canvas draws a result node and a preview dock. The API checks declared columns against the described output and writes descriptions to the backing asset's column notes on publish.

**Tech Stack:** TypeScript, zod, React 19, @xyflow/react, zustand, NestJS + Prisma, Jest (web unit, API), Playwright CT (web components), Playwright MCP on the k3d stack.

**Spec:** `docs/superpowers/specs/2026-12-20-canvas-result-table-design.md`

## Global Constraints

- `packages/schemas/src/visual-query.ts` stays self-contained: no extension-less relative imports (the API loads it under Node type-stripping).
- A spec without `result` generates byte-identical SQL to today.
- Limits: 200 result columns, 5 examples of 200 chars, 2,000-char descriptions.
- Expected types, exactly: `any`, `text`, `integer`, `decimal`, `date`, `timestamp`, `boolean` (labels: Any, Text, Whole number, Decimal number, Date, Date & time, Yes/no). `integer` fits `decimal`; `any` fits everything.
- Preview: 20 rows, runs on open and on **Run again** only, viewer's own rights, existing `startQuery`/`waitForRun`/`fetchRows`.
- Nothing typed about a column (name, description, type, examples, term) is dropped silently: declared rows survive unlink, table removal and typed SQL.
- Visual language: flat, 4px frames, square nodes, no offset shadows, mono caps headers, toolbar rows like the assets filter bar.
- Every user-facing string in `apps/web/i18n/en.json` and `de.json` (parity test `bun run --cwd apps/web test:i18n`).
- Commits on `feat/data-products`, few and meaningful, ending with `Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>`.
- Don't run the full `apps/cli` pytest beside the stack.

## Review Focus

1. **Output names that need quoting** (`Order Total`, `order`, `Region`) — linking, calculating, sorting and renaming produce valid SQL with quoted identifiers, and the trailing `AS "Order Total"` is read back as the name. Test in Task 1 and Task 2.
2. **Duplicate or empty names** — adding or renaming to a name that already exists (case-insensitive) or is blank is refused with a message, nothing changes. Test in Task 2.
3. **Removing a table that feeds declared rows** — those rows stay as "needs a source" with their descriptions; picked rows from it disappear. Test in Task 4.
4. **Typed SQL re-read with a result in place** — descriptions survive; an output renamed in SQL leaves the declared old name as "needs a source" and adds the new name as a picked row. Test in Task 4.
5. **A slow preview superseded by a newer run** — the older run's rows never replace the newer one's; an error shows inline, not as a toast storm. Test in Task 7.

---

### Task 1: Result in the spec schema and the generator

**Files:**
- Modify: `packages/schemas/src/visual-query.ts`
- Modify: `apps/web/components/visual-schema/lib/spec-reducer.ts` (`createVisualSchemaSpecSchema`, `sanitizeSpecAgainstCatalog` carry `result`)
- Test: `apps/api/src/data-products/visual-query-sql.spec.ts`

**Interfaces:**
- Produces (all exported from `@workspace/schemas/visual-query`):
  - `VISUAL_QUERY_RESULT_TYPES` (the seven values above), `type VisualQueryResultType`, `VISUAL_QUERY_MAX_RESULT_COLUMNS = 200`
  - `VisualQueryResultColumnSchema = z.strictObject({ name: string 1–255, declared?: boolean, description?: string ≤2000, type?: enum, examples?: string(1–200)[] ≤5, term?: { id: string 1–64, key: string 1–255, term: string 1–255 } })`, `type VisualQueryResultColumn`
  - `VisualQueryResultSchema = z.strictObject({ x?: finite, y?: finite, columns: VisualQueryResultColumn[] ≤200 default [] })`, `type VisualQueryResult`; `VisualQuerySpecSchema` gains `result: VisualQueryResultSchema.optional()`
  - `selectItemName(item: string): string | null` — the output name of a SELECT item from a trailing `AS name` / `AS "quoted ""name"""` (unquoted names lower-cased as SQL folds them), else null
  - `interface VisualQueryOutput { name: string; item: string; source: { kind: "column"; tableId: string; column: string } | { kind: "expression"; text: string } }`
  - `visualQueryOutputs(spec: VisualQuerySpec): VisualQueryOutput[]` — the SELECT items in today's order with their output names (collision aliases `alias_col` included); expressions without `AS` get `name` = the item text
  - `resultTypeFits(expected: VisualQueryResultType | undefined, actual: string | null | undefined): boolean` — families from the SQL type: text (char/varchar/text/string/uuid/json/enum), integer (int family), decimal (numeric/decimal/real/float/double), date, timestamp (timestamp*/datetime), boolean; unknown actual → true
  - new diagnostic code `"unlinked_result_column"` (level `warning`, `column` = the name)

- [ ] **Step 1: Write failing tests** in `visual-query-sql.spec.ts`:
  - `orders the SELECT by the result columns`: spec with tables `o` keep `[id,total]`, `c` keep `[name]`, `result.columns` names `[name,total,id]` → SQL select list is `c.name, o.total, o.id` in that order.
  - `keeps outputs the result does not name, after the named ones`.
  - `warns about declared columns that nothing feeds and leaves them out`: result has `margin_pct` (declared) → diagnostic `{ level: "warning", code: "unlinked_result_column", column: "margin_pct" }`, SQL has no `margin_pct`.
  - `without a result the SQL is unchanged`: three existing fixtures generate the same string as before (copy their current expected SQL).
  - `reads output names`: `selectItemName('sum(o.total) AS revenue') === 'revenue'`, `selectItemName('o.total AS "Order Total"') === 'Order Total'`, `selectItemName('count(*)') === null`, `selectItemName('x AS Region') === 'region'`.
  - `resultTypeFits`: `("integer","BIGINT")` true, `("decimal","INTEGER")` true, `("integer","NUMERIC")` false, `("text","VARCHAR")` true, `("date","TIMESTAMP")` false, `("any","BLOB")` true, `("decimal", null)` true.
  - `the spec schema keeps result`: `VisualQuerySpecSchema.parse({ tables: [], result: { columns: [{ name: "a", declared: true }] } }).result?.columns[0]?.name === "a"`; 6 examples fails to parse.
- [ ] **Step 2:** Run `bun run --cwd apps/api test -- src/data-products/visual-query-sql.spec.ts` → the new tests FAIL.
- [ ] **Step 3: Implement** the exports above in `visual-query.ts`. In `generateVisualQuerySql`, build the select list from `visualQueryOutputs(spec)`; when `spec.result?.columns.length`, stable-sort outputs by the index of their (case-insensitive) name in `result.columns` (unnamed last, original order), and push one `unlinked_result_column` warning per `declared` result column with no output. In `spec-reducer.ts`, add `result: VisualQueryResultSchema.optional()` to `createVisualSchemaSpecSchema` and keep `spec.result` in the object `sanitizeSpecAgainstCatalog` returns.
- [ ] **Step 4:** Run the same command → PASS. Run `bun run --cwd apps/web test:unit -- visual-schema` → PASS (`sql-to-spec.spec.ts` unchanged).
- [ ] **Step 5: Commit** `feat(visual-query): result columns in the spec, ordered SELECT`.

### Task 2: Result reducers and calculations

**Files:**
- Create: `apps/web/components/visual-schema/lib/result-calc.ts`
- Create: `apps/web/components/visual-schema/lib/result-spec.ts`
- Test: `apps/web/components/visual-schema/lib/result-calc.spec.ts`, `apps/web/components/visual-schema/lib/result-spec.spec.ts`

**Interfaces:**
- Consumes: Task 1 exports; `CatalogLike`, `withExtras`, `makeSpecId` from `spec-reducer.ts`; `quoteSqlIdent` from visual-query.
- Produces, `result-calc.ts`:
  - `type AggregateFn = "count" | "count_distinct" | "sum" | "avg" | "min" | "max"`
  - `type ResultCalc = { fn: "count" } | { fn: Exclude<AggregateFn, "count">; tableId: string; column: string } | { formula: string }`
  - `readAggregate(item: string, spec: VisualQuerySpec): { fn: AggregateFn; tableId?: string; column?: string } | null` — recognises `count(*)`, `count(distinct a.c)`, `sum|avg|min|max(a.c)` (any case, optional quotes), alias resolved to the table id
  - `calcSql(calc: ResultCalc, name: string, spec: VisualQuerySpec): string` — e.g. `sum(o.total) AS revenue`, `count(DISTINCT o.customer_id) AS buyers`, `<formula> AS "Order Total"`
  - `isAggregateItem(item: string): boolean` (any `count|sum|avg|min|max(` call)
  - `type ResultOrdering = { sort: { name: string; dir: "asc" | "desc" }[]; limit: number | null }`
  - `readTail(tail: string | undefined): ResultOrdering | null` — reads only `ORDER BY <name> [ASC|DESC], … [LIMIT n]` (names quoted or not); anything else → null; undefined → `{ sort: [], limit: null }`
  - `writeTail(ordering: ResultOrdering): string | undefined`
- Produces, `result-spec.ts`:
  - `type ResultSource = { kind: "column"; tableId: string; column: string } | { kind: "aggregate"; fn: AggregateFn; tableId?: string; column?: string; text: string } | { kind: "formula"; text: string } | { kind: "sql" } | { kind: "none" }`
  - `interface ResultRow { name: string; declared: boolean; description?: string; type?: VisualQueryResultType; examples?: string[]; term?: VisualQueryResultColumn["term"]; source: ResultSource; actualType: string | null; typeMismatch: boolean }`
  - `resultRows(spec, catalog: CatalogLike | null, described?: { name: string; type: string }[] | null, writtenInSql?: boolean): ResultRow[]` — stored columns first in stored order, then outputs the result does not name (picked); `writtenInSql` → rows from `described`, source `sql`
  - `hasDeclaredColumns(spec): boolean`
  - `reconcileResult(spec): VisualQuerySpec` — no `result` → unchanged; else append outputs not named (picked, `declared` omitted), drop non-declared columns without output
  - `type ResultEdit = { spec: VisualQuerySpec } | { error: "duplicate_name" | "invalid_name" | "too_many" }`
  - `addResultColumns(spec, names: string[]): ResultEdit` — trims, splits nothing (caller splits), adds declared rows, creates `result` (with current outputs as picked rows first) when absent
  - `updateResultColumn(spec, name, patch: { name?: string; description?: string | null; type?: VisualQueryResultType | null; examples?: string[]; term?: VisualQueryResultColumn["term"] | null }): ResultEdit` — any patch marks the row declared; a rename also renames its source (`names` entry of the kept column, or the `AS` of its `extras.select` item)
  - `removeResultColumn(spec, name): VisualQuerySpec` — removes the row and its source (unkeeps the column / drops the select item)
  - `moveResultColumn(spec, name, toIndex: number): VisualQuerySpec`
  - `linkResultColumn(spec, name, source: { tableId: string; column: string }): VisualQuerySpec` — drops the row's current source, keeps `source.column` on the table with `names[column] = name` (no entry when equal); a different row previously fed by that column loses it (declared → needs a source, picked → removed)
  - `unlinkResultColumn(spec, name): VisualQuerySpec` — removes the source; declared row stays, picked row goes
  - `calculateResultColumn(spec, name, calc: ResultCalc): VisualQuerySpec` — replaces the row's source by `calcSql(...)` in `extras.select`; sets `groupByKept` when any `extras.select` item `isAggregateItem` and something is kept, clears it when none is
  - `setResultOrdering(spec, ordering: ResultOrdering): VisualQuerySpec` and `setResultDistinct(spec, on: boolean): VisualQuerySpec`
  - `moveResultNode(spec, x: number, y: number): VisualQuerySpec`
  - `mergeDeclaredColumns(spec, columns: { name: string; description?: string; type?: VisualQueryResultType; examples?: string[]; term?: VisualQueryResultColumn["term"] }[], remove?: string[]): VisualQuerySpec` — by name (case-insensitive): updates fields given, adds missing as declared, removes only `remove`

- [ ] **Step 1: Write failing tests** (`result-calc.spec.ts`): `readAggregate` for `COUNT(*) AS n` → `{fn:"count"}`, `sum("o"."total") as revenue` → `{fn:"sum", tableId: <o's id>, column:"total"}`, `sum(o.total) * 2 AS x` → null; `calcSql({fn:"avg",tableId,column:"total"},"Avg Total",spec) === 'avg(o.total) AS "Avg Total"'`; `readTail('ORDER BY revenue DESC LIMIT 100')` → `{sort:[{name:"revenue",dir:"desc"}],limit:100}`; `readTail('HAVING count(*) > 2')` → null; `writeTail({sort:[{name:"Order Total",dir:"asc"}],limit:null}) === 'ORDER BY "Order Total" ASC'`.
- [ ] **Step 2: Write failing tests** (`result-spec.spec.ts`), each asserting `generateVisualQuerySql(...).sql` where SQL matters:
  - `adding declared columns keeps the picked ones first`; `refuses a duplicate name, any case` (`addResultColumns(spec,["Region"])` with `region` present → `{error:"duplicate_name"}`); `refuses a blank name`.
  - `link names the kept column after the row`: link `area` to `r.name` → SQL contains `r.name AS area`; row source `{kind:"column"}`.
  - `linking a column that fed another declared row leaves that row needing a source`.
  - `unlink keeps a declared row, drops a picked one`.
  - `rename follows the source`: rename linked `total` to `Order Total` → SQL has `o.total AS "Order Total"`; rename of a `sum(...) AS revenue` row rewrites its alias.
  - `calculate count groups by the rest`: keep `region`, calculate `deal_count` `{fn:"count"}` → SQL has `count(*) AS deal_count` and `GROUP BY r.region`; removing it drops `GROUP BY`.
  - `reconcile drops picked rows without output and keeps declared ones`.
  - `typeMismatch`: declared `revenue` type `integer` linked to a `NUMERIC` column → `typeMismatch: true`.
  - `mergeDeclaredColumns updates by name and removes only what it is told`.
- [ ] **Step 3:** Run `bun run --cwd apps/web test:unit -- result-` → FAIL.
- [ ] **Step 4: Implement** both files to the interfaces. Every reducer returns a spec passed through `reconcileResult`; `extras` changes go through `withExtras`.
- [ ] **Step 5:** Run the same command → PASS.
- [ ] **Step 6: Commit** `feat(visual-schema): result table reducers and calculations`.

### Task 3: The linker

**Files:**
- Create: `apps/web/components/visual-schema/lib/link-result.ts`
- Test: `apps/web/components/visual-schema/lib/link-result.spec.ts`

**Interfaces:**
- Consumes: `ResultRow`, `resultRows`, `linkResultColumn` (Task 2); `resultTypeFits` (Task 1); `QueryCatalog` columns carry `term?: { id; key; term }`.
- Produces:
  - `type LinkTarget = { tableId: string; column: string }`
  - `interface ResultLinkPlan { linked: { name: string; target: LinkTarget }[]; choices: { name: string; options: LinkTarget[] }[]; unmatched: string[] }`
  - `planResultLinks(spec: VisualQuerySpec, catalog: CatalogLike & { sources?: … columns with term? }): ResultLinkPlan` — only rows with source `none`
  - `normaliseName(name: string): string` (lower-case, drops `_ - space`)
  - `applyResultLinks(spec, linked: ResultLinkPlan["linked"]): VisualQuerySpec`

Scoring (decided here): strong = `normaliseName` equal, or the row's `term.id` equals the column's `term.id`; weak = equal after removing one affix from either side (`id`, `name`, `key`, `code`, `eur`, `usd`, `amount`, `count`, `s` plural) or a declared example equal (case-insensitive) to the column name; a column whose catalog type does not `resultTypeFits` the row's `type` is never a candidate; a column already feeding a declared row is not a candidate. One strong, or zero strong and one weak → linked; several at the top level → choice; none → unmatched.

- [ ] **Step 1: Write failing tests:** `links an exact name across tables`, `links by glossary term`, `offers a choice when two tables have region`, `skips a column whose type cannot hold the expected type`, `weak match customer_name → customer when nothing stronger`, `never touches a linked row`, `applyResultLinks writes the SQL names` (SQL contains `c.customer_name AS customer`).
- [ ] **Step 2:** `bun run --cwd apps/web test:unit -- link-result` → FAIL.
- [ ] **Step 3: Implement** to the interfaces and scoring above.
- [ ] **Step 4:** Same command → PASS.
- [ ] **Step 5: Commit** `feat(visual-schema): link result columns to canvas columns`.

### Task 4: Store and adapter

**Files:**
- Modify: `apps/web/components/data-query/query-schema-store.ts`
- Modify: `apps/web/components/data-query/use-query-schema-adapter.tsx`
- Modify: `apps/web/components/visual-schema/types.ts`
- Test: `apps/web/components/data-query/query-schema-store.spec.ts` (create), `apps/web/components/visual-schema/lib/sql-to-spec.spec.ts`

**Interfaces:**
- Consumes: Tasks 2–3.
- Produces, `QuerySchemaState` additions: `resultChoices: Record<string, LinkTarget[]>`; actions `addResultColumns(names: string[]): ResultEdit["error"] | null`, `updateResultColumn(name, patch): … | null`, `removeResultColumn(name)`, `moveResultColumn(name, toIndex)`, `linkResultColumn(name, target)`, `unlinkResultColumn(name)`, `calculateResultColumn(name, calc)`, `setResultOrdering(o)`, `setResultDistinct(on)`, `moveResultNode(x, y)`, `linkResultColumns(): { linked: number; total: number }`, `mergeDeclaredColumns(columns, remove?)`. `commitSpec` runs `reconcileResult` before generating. `addTables`: when `hasDeclaredColumns(spec)`, created tables keep no columns, then `linkResultColumns()` runs in the same undo step; else as today.
- Produces, `types.ts`: `interface VisualSchemaResultApi { mode: "promise" | "sketch"; rows: ResultRow[]; sql: string; writtenInSql: boolean; choices: Record<string, LinkTarget[]>; ordering: ResultOrdering | null; distinct: boolean; groupedBy: string[]; position: { x: number; y: number } | null; addColumns; updateColumn; removeColumn; moveColumn; link; unlink; calculate; setOrdering; setDistinct; linkAll; moveNode; fillWithAi?: () => void }` (signatures as the store actions); `VisualSchemaAdapter.result?: VisualSchemaResultApi`.
- Produces, `useQuerySchemaAdapter(store, catalog, options)` gains `options.result?: { mode: "promise" | "sketch"; sql?: string; described?: { name: string; type: string }[] | null; writtenInSql?: boolean; fillWithAi?: () => void }`; without it `adapter.result` is undefined.

- [ ] **Step 1: Write failing tests** (`query-schema-store.spec.ts`, store built with a two-table catalog fixture):
  - `adding a table to a result with declared columns keeps no columns and links`: declare `region`, add `deals` (has `region`) → `deals.keep` is `["region"]`, toast count `{linked:1,total:1}`.
  - `adding a table to an empty result keeps columns as today` (first 8).
  - `removing a table keeps declared rows as needing a source` (Review Focus 3): declared `region` linked to `deals.region`, picked `stage`; remove `deals` → rows `[region]`, source `none`, description intact.
  - `undo after calculate restores grouping`.
- [ ] **Step 2: Write failing test** in `sql-to-spec.spec.ts` (Review Focus 4): `a re-read keeps the result`: spec with declared `revenue` (description "Net, EUR") and SQL typed as `SELECT o.total AS amount FROM …` → mapped spec still has `result`, `resultRows` gives `revenue` (source `none`, description kept) and `amount` (picked).
- [ ] **Step 3:** `bun run --cwd apps/web test:unit -- query-schema-store sql-to-spec` → FAIL.
- [ ] **Step 4: Implement** store actions, `reconcileResult` in `commitSpec`, the `addTables` rule, the adapter option and `VisualSchemaResultApi`. `sql-to-spec` already keeps non-SQL keys; fix only if the test shows it doesn't.
- [ ] **Step 5:** Same command → PASS; `bun run --cwd apps/web typecheck` → no errors.
- [ ] **Step 6: Commit** `feat(visual-schema): result actions in the query store and adapter`.

### Task 5: The result node on the canvas

**Files:**
- Create: `apps/web/components/visual-schema/nodes/schema-result-node.tsx`
- Create: `apps/web/components/visual-schema/nodes/result-add-column.tsx` (inline entry)
- Create: `apps/web/components/visual-schema/nodes/result-chips.tsx` (Filter, Sort, Limit, Distinct, "kept as written", "Grouped by …")
- Modify: `apps/web/components/visual-schema/visual-schema-canvas.tsx`, `apps/web/components/visual-schema/types.ts`, `apps/web/components/visual-schema/visual-schema.css`
- Modify: `apps/web/i18n/en.json`, `apps/web/i18n/de.json` (`visualSchema.result.*`)
- Test: `apps/web/tests/components/visual-schema.spec.tsx`, fixture `apps/web/tests/components/fixtures/visual-schema-harness.tsx` (harness prop `result?: "promise" | "sketch"`)

**Interfaces:**
- Consumes: `adapter.result` (Task 4).
- Produces: node type `"schema-result"` with id `RESULT_NODE_ID = "__result__"` (exported from `types.ts`); row handles `resultRowHandleId(name: string): string`; edges type `"schema-result-link"` from the source column handle (`colHandleId`) to the row handle, for rows with source `column`, and from each column named in an aggregate. `SchemaTableActions` gains `onPeekRows?: (tableId: string) => void` (used in Task 7). The canvas reports a selected result row through `onSelectionChange` as table ids `[]` and a new callback `onSelectResultColumn?: (name: string | null) => void` on `VisualSchemaCanvas` props.

Behaviour (from the spec, "The result table"): always rendered when `adapter.result` exists; never in a delete selection, not hideable or collapsible; default position right of the right-most table, vertically centred, until moved (`moveNode`); header `RESULT · n columns`, actions Preview (calls `onOpenPreview`, new canvas prop), Link columns (`linkAll` + toast "Linked x of y columns"), Fill with AI (only when `fillWithAi` and a row needs a source); rows draggable to reorder (`moveColumn`); row line 1 name · actual type · source text, line 2 description (muted, one line, truncated); needs-a-source rows dashed amber with a "Which one?" popover when `choices[name]` exists; mismatch rows amber with a tooltip "Expected a number, is TEXT"; written-in-SQL banner; empty state with the two (three with AI) starts; footer Add column + chips; row context menu Rename, Describe…, Calculate ▸, Link to ▸, Unlink, Remove from result. Read-only when `!canEdit`. The canvas empty state (`schema-canvas-empty`) is not shown when the result node is there; the result node's own empty state replaces it.

- [ ] **Step 1: Write failing component tests** (`visual-schema.spec.tsx`, harness with `result: "promise"`):
  - `shows the result table and it cannot be deleted`: `getByTestId("vs-result")` visible; select it and press Backspace → still visible.
  - `adds pasted columns`: focus `vs-result-add`, paste `region, deal_count\nrevenue` → three rows `vs-result-row-region` etc. with `data-state="none"`.
  - `links when a table is dropped`: add the `deals` fixture table → row `region` has `data-state="column"` and text `deals.region`.
  - `calculates a count`: row menu → Calculate → Count rows on `deal_count` → row text `count rows`, chip `vs-result-grouped` visible.
  - `refuses a duplicate name` (Review Focus 2): add `Region` when `region` exists → inline message `vs-result-add-error` with the duplicate text, row count unchanged.
- [ ] **Step 2:** `bun run --cwd apps/web test:component -- visual-schema` → FAIL.
- [ ] **Step 3: Implement** the node, inline entry, chips, canvas wiring, CSS and EN/DE strings.
- [ ] **Step 4:** Same command → PASS; `bun run --cwd apps/web test:i18n` → PASS.
- [ ] **Step 5: Commit** `feat(visual-schema): the result table on the canvas`.

### Task 6: Result column inspector and formula editor

**Files:**
- Create: `apps/web/components/visual-schema/panels/result-column-panel.tsx`
- Create: `apps/web/components/visual-schema/panels/result-formula-dialog.tsx`
- Modify: `apps/web/components/visual-schema/visual-schema-workspace.tsx` (selected result column → Properties tab shows the panel)
- Modify: i18n EN/DE
- Test: `apps/web/tests/components/visual-schema.spec.tsx`

**Interfaces:**
- Consumes: `adapter.result`, `GlossaryTermsPicker`-style term lookup (`lookupTerms` from `@/lib/semantic-api`), `SqlEditor` (`@/components/data-query/sql-editor`) for formulas.
- Produces: `ResultColumnPanel({ row, api, catalog, canEdit, note?: React.ReactNode })`; `VisualSchemaExtensions.resultColumnNote?: React.ReactNode` (Data Products passes "These go into the contract readers and agents see.").

Fields: name (Enter/blur saves; error inline), description (textarea, saves on blur), expected type select (seven labels), examples (chip input, max 5), glossary term (single), source (Link to picker over canvas columns grouped by table alias, or the calculation with Change… / Remove), Remove from result. Formula dialog: one-expression SQL editor with catalog autocomplete and the aliases listed; Save calls `calculate(name, { formula })`.

- [ ] **Step 1: Write failing tests:** `describes a column` (select row, type description, blur → row line 2 shows it); `sets an expected type and shows a mismatch` (set Whole number on a TEXT-linked row → `data-mismatch="true"`); `writes a formula` (dialog → `o.total * 0.2` → row text `formula`).
- [ ] **Step 2:** `bun run --cwd apps/web test:component -- visual-schema` → FAIL.
- [ ] **Step 3: Implement.**
- [ ] **Step 4:** Same command → PASS.
- [ ] **Step 5: Commit** `feat(visual-schema): describe, type and calculate result columns`.

### Task 7: Preview dock

**Files:**
- Create: `apps/web/components/visual-schema/lib/use-canvas-preview.ts`
- Create: `apps/web/components/visual-schema/preview-dock.tsx`
- Modify: `apps/web/components/visual-schema/visual-schema-workspace.tsx` (dock under the canvas, resizable, default 240px), `nodes/schema-table-node.tsx` (context menu "Peek rows")
- Modify: i18n EN/DE
- Test: `apps/web/components/visual-schema/lib/use-canvas-preview.spec.ts`, `apps/web/tests/components/visual-schema.spec.tsx`

**Interfaces:**
- Consumes: `startQuery`, `waitForRun`, `fetchRows`, `runErrorMessage` (`@/lib/data-query`); `ResultsGrid` (`@/components/data-query/results-grid`); `adapter.result.sql`.
- Produces:
  - `PREVIEW_ROWS = 20`; `previewSqlOf(sql: string): string` → `SELECT * FROM (\n<sql without trailing ;>\n) AS preview LIMIT 20`; `peekSqlOf(table: VisualQueryTable): string` → `SELECT <kept columns, or *> FROM <sqlName> LIMIT 20`
  - `useCanvasPreview(run?: PreviewRunner): { state: { status: "idle" | "running" | "done" | "error"; rows?: QueryRows; error?: string; ranSql?: string; ranAt?: number }; run: (sql: string) => void }`, `type PreviewRunner = (sql: string) => Promise<QueryRows>` (default uses the three query calls); a run started later always wins
  - `PreviewDock({ target: "result" | string /* table id */, onTargetChange, tables, resultSql, descriptions: Record<string,string>, onClose })`; stale when `previewSqlOf(currentSql) !== state.ranSql`

- [ ] **Step 1: Write failing unit tests** (`use-canvas-preview.spec.ts`, injected runner): `wraps the result SQL with a limit of 20` (strips `;`); `the later run wins` (Review Focus 5: first runner resolves after the second; final rows are the second's); `an error is kept as state`.
- [ ] **Step 2: Write failing component test:** `previews the result` (mock query endpoints in the harness to return 2 rows; click `vs-result-preview` → `vs-preview-dock` shows 2 rows; change a column → `vs-preview-stale` visible).
- [ ] **Step 3:** run `bun run --cwd apps/web test:unit -- use-canvas-preview` and `test:component -- visual-schema` → FAIL.
- [ ] **Step 4: Implement.** No automatic re-run after the first; Run again primary while stale; without rows access show the engine's message inline.
- [ ] **Step 5:** Same commands → PASS.
- [ ] **Step 6: Commit** `feat(visual-schema): preview 20 rows from the canvas`.

### Task 8: Data Products contract in the API

**Files:**
- Create: `apps/api/src/data-products/result-contract.ts`
- Test: `apps/api/src/data-products/result-contract.spec.ts`, `apps/api/src/data-products/data-products.service.spec.ts`
- Modify: `apps/api/src/data-products/data-products.dto.ts` (`PreviewOutputPortDto.result?: ResultContractColumnDto[]`), `apps/api/src/data-products/data-products.service.ts` (`previewPort`, `inspectPort` context, `publishVersion`)
- Regenerate: `bun run --cwd apps/api openapi:generate`, `bun run --cwd packages/api-client codegen`

**Interfaces:**
- Consumes: `VisualQuerySpec`, `VisualQueryResultColumn`, `resultTypeFits` (Task 1).
- Produces:
  - `interface ResultContractColumn { name: string; type?: VisualQueryResultType; description?: string; termId?: string }`
  - `declaredColumnsOf(spec: VisualQuerySpec | undefined): ResultContractColumn[]` (declared rows only)
  - `resultProblems(declared: ResultContractColumn[], described: { name: string; type: string }[]): string[]` — exact copy: `` `${name}` has no source yet. `` and `` `${name}` should be ${expectedLabel} but is ${actual}. `` with labels `text`, `a whole number`, `a number`, `a date`, `a date and time`, `yes/no`; name match case-insensitive
  - `resultNotes(declared, described): { columnName: string; description?: string; termId?: string }[]` — only described columns with a description or term; `columnName` as described
  - `ResultContractColumnDto { name: string (1–255); type?: one of the seven; description?: string ≤2000; termId?: string }`
  - `inspectPort(..., context.result?: ResultContractColumn[])` appends `resultProblems` to `problems`
  - `publishVersion`: reads `declaredColumnsOf(draft.spec)` per port, refuses as for other problems, and after each backing asset is written upserts `AssetColumnAnnotation` (`description`, `termId`, `updatedBy`) for `resultNotes(...)`; other fields untouched; nothing written for rows without description or term

- [ ] **Step 1: Write failing tests** (`result-contract.spec.ts`): problems for an unlinked declared column, for `integer` against `VARCHAR`, none for `decimal` against `INTEGER`, case-insensitive match; `resultNotes` keeps described casing, skips empty.
- [ ] **Step 2: Write failing service tests:** `preview reports declared columns without a source` (`previewPort` with `result:[{name:"margin_pct"}]` → `canPublish:false`, problem text); `publish writes result descriptions to the port's column notes` (draft spec with declared `revenue` description "Net revenue in EUR" → `assetColumnAnnotation.upsert` called with `{ assetId: backingAssetId, columnName: "revenue" }` and `description`).
- [ ] **Step 3:** `bun run --cwd apps/api test -- src/data-products/result-contract.spec.ts src/data-products/data-products.service.spec.ts` → FAIL.
- [ ] **Step 4: Implement**, regenerate OpenAPI and the client.
- [ ] **Step 5:** Same command → PASS; `bun run --cwd apps/api check-types` → clean.
- [ ] **Step 6: Commit** `feat(data-products): result columns are the port's contract`.

### Task 9: Wire both places

**Files:**
- Modify: `apps/web/components/data-products/editor/port-designer.tsx` (`result: { mode: "promise", sql: design.sql, described, writtenInSql: Boolean(design.mapping && !design.mapping.ok), fillWithAi }`, `resultColumnNote`)
- Modify: `apps/web/components/data-products/editor/edit-data-product.tsx`, `apps/web/components/data-products/create/create-data-product.tsx` (pass the preview's columns as `described`; send `result: declaredColumnsOf(spec)` mapped to the DTO with the preview request)
- Modify: `apps/web/lib/data-products.ts` (`previewOutputPort` body gains `result`)
- Modify: `apps/web/components/data-products/output-preview.tsx` (Review: description under each column name, from the result rows by name)
- Modify: `apps/web/components/data-query/query-schema-tab.tsx` (`result: { mode: "sketch", sql }`)
- Test: `apps/web/tests/components/edit-data-product.spec.tsx`, `apps/web/tests/components/query-schema-tab.spec.tsx`

**Interfaces:**
- Consumes: Tasks 4–8. `fillWithAi` builds the prompt: `Find sources for these result columns: ` + rows needing a source as `name (description; expected type)` joined by `; `, and calls `assistant.sendMessage(prompt)`; present only when `assistant?.active`.

- [ ] **Step 1: Write failing tests:** edit page `the designer shows the result table with the port's columns` (fixture port with SQL → rows match the kept columns); `review shows a column description`; `preview request carries declared columns` (spy on the preview route body); Query tab `shows the result table as a sketch` (`vs-result` with `data-mode="sketch"`, no contract note).
- [ ] **Step 2:** `bun run --cwd apps/web test:component -- edit-data-product query-schema-tab` → FAIL.
- [ ] **Step 3: Implement.**
- [ ] **Step 4:** Same command → PASS.
- [ ] **Step 5: Commit** `feat(data-products): result table in the port designer and the workbench`.

### Task 10: Assistant: see and set the result

**Files:**
- Modify: `packages/schemas/src/assistant.ts` (`set_result` action, `pageChangesOf` → `result`, the data-product context modules' `uiActions`)
- Modify: `apps/api/src/assistant.service.ts` (`modelEmittable`, `proposePageChanges` defers `set_result`, `describeProposedChanges` "declare n result columns", `describeActions`, prompt doc line)
- Modify: `apps/web/components/data-products/editor/use-data-product-assistant.ts` (context `metadata.result`, `metadata.needsSource`; `applyAction` `set_result` → `mergeDeclaredColumns` with terms resolved by `resolveGlossaryTerms`; `snapshotFor` counts it as a canvas change)
- Modify: `apps/web/hooks/use-assistant-changes.ts` (`needsPage` includes `set_result`); the proposal card that renders `pageChangesOf(...)` lists result columns as `name — description`
- Modify: `apps/web/components/data-products/editor/port-assistant-tab.tsx` (empty-canvas starter "I need these columns: …")
- Test: `apps/api/src/assistant.service.spec.ts`, `apps/web/lib/assistant-*.spec.ts` or a new `packages`-level case where `pageChangesOf` is tested

**Interfaces:**
- Produces: `assistantSetResultActionSchema = z.object({ type: z.literal("set_result"), columns: z.array(z.object({ name: string 1–255, description?: string ≤2000, type?: enum of the seven (literal list inlined, same values as `VISUAL_QUERY_RESULT_TYPES`), examples?: string ≤200 [] ≤5, term?: string ≤255 })).max(200), remove?: string[] ≤200, summary?: string })`; `AssistantPageChanges.result: { columns; remove } | null`.
- Prompt line (exact): `  {"type":"set_result","columns":[{"name":"...","description":"...","type":"text|integer|decimal|date|timestamp|boolean","examples":["..."]}],"remove":["..."],"summary":"..."} — declare the columns the result must have; rows link by name, so a set_sql that names outputs after them fills them. Never removes a column not listed in remove.`

- [ ] **Step 1: Write failing tests:** API `defers set_result on a data product page and describes it` (proposal text contains `declare 2 result columns`); `drops set_result outside data product contexts`; schema `pageChangesOf collects set_result`; web bridge `set_result merges declared columns and undo restores the canvas` (call `applyAction` then `restoreSnapshot` on a design from `usePortDesign` in a hook test, or in `edit-data-product.spec.tsx` through the panel's apply/undo).
- [ ] **Step 2:** run `bun run --cwd apps/api test -- src/assistant.service.spec.ts` and the web test → FAIL.
- [ ] **Step 3: Implement.**
- [ ] **Step 4:** Same commands → PASS.
- [ ] **Step 5: Commit** `feat(assistant): declare result columns from the chat`.

### Task 11: Docs, release notes, live check on the stack

**Files:**
- Modify: `apps/documentation/docs/visual-schema.mdx` (result table, calculations, preview), `apps/documentation/docs/data-products/index.mdx` or `ports-and-governance.mdx` (the contract: checks before publishing, descriptions in the contract)
- Create: `changelog.d/<fragment>` via the release-notes skill
- Update: `docs/prd/DP-data-products.md` status line and `docs/prd/visual-schema/README.md` (one line each, link the design)

- [ ] **Step 1:** Write docs and the fragment (release-notes skill).
- [ ] **Step 2:** `bun run --cwd apps/web typecheck`, `bun run --cwd apps/web lint`, `bun run --cwd apps/api check-types`, `bun run --cwd apps/api lint` → clean.
- [ ] **Step 3: Live check** at `http://mac.local:3000` (already signed in) with Playwright MCP, screenshots into `.playwright-mcp/`:
  - `dp-round-two` → **Deals by region** edit: the result table shows the port's current columns; Preview shows ≤20 rows with masks; Review unchanged in content.
  - `data-products-test` → new Data Product, result-first: paste `region, deal_count, revenue, margin_pct`, drop the deals table → region links, Calculate count and sum, `margin_pct` stays "needs a source"; Review shows the problem and Publish is refused; remove `margin_pct`, describe `revenue`, publish (if the inputs need no consent there) and confirm the description in the port's ODCS export.
  - Data-first: new product, drop a table, uncheck columns → result trims; Query data workbench shows the result as a sketch.
  - Typed SQL with a `WITH` → "from SQL" banner, descriptions still editable.
  - Light and dark theme, 1280px and 1600px wide.
- [ ] **Step 4:** Fix what the live check finds (each with a test where it is behaviour).
- [ ] **Step 5: Commit** `docs(visual-schema): the result table` (and fix commits as needed).
