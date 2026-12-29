# 02 · UI/UX Critique, Research & Redesign Plan

Part of [Feature & Code Review](README.md). Directly audits every UI/UX concern raised on the `feat/ossie-metrics` branch (`apps/web/components/data-products/metrics/` and `apps/web/components/glossary/model/`) against Classifyre's Information Architecture (`apps/web/ia/patterns.md`, `objects.md`, `map.md`) and industry best practices for semantic layer explorers.

---

## 1. Drawers (`Sheet`) → Dedicated Pages with Breadcrumbs & Vertical Stepper

### What the branch does today (and why it feels wrong)
A repo-wide search for `SheetContent` shows **only 5 usages** in all of `apps/web/components/`:
- **Pre-existing (3):** `audit-history.tsx:606`, `workflows/connect-agent.tsx:108`, `data-products/version-sheet.tsx:171` — **all lightweight read-only inspection sheets; zero forms.**
- **Added on this branch (2):**
  1. [metric-editor.tsx](../../../../apps/web/components/data-products/metrics/metric-editor.tsx#L411) (**817 lines**) — Full create/edit form with 14+ fields across 4 sections (Identity & Meaning, Calculation with Simple/SQL Formula + conditions + key picker, Unit/Format/Decimals/Better when, Live Check + masked-group audit) stuffed into a `Sheet`!
  2. [metric-sheet.tsx](../../../../apps/web/components/data-products/metrics/metric-sheet.tsx#L166) — Read-only detail drawer opened on every table row click.

`metric-editor.tsx` directly violates **`apps/web/ia/patterns.md`**:
- **§Tab, section, drawer, dialog or page** (`patterns.md:36-43`):
  > **Drawer:** look at one item without losing the list or canvas.
  > **Page:** anything worth a link, or longer than a dialog.
- **§Forms with steps** (`patterns.md:19-25`):
  > All steps are on one page, one below the other. The step list only scrolls to them; there is no "Next", and nothing is hidden behind a step. The list stands to the right of the steps, from top to bottom (`VerticalStepperNav`). Only on a phone (below `md`) is it a strip across the top (`HorizontalStepperNav`).
- **Cascading hacks caused by the `Sheet`:**
  - Because Radix `Sheet` traps pointer/focus outside the modal, `metrics-tab.tsx:157` hides the page AI assistant when editing and `metric-editor.tsx:413-424, 800-805` hacks `EmbeddedAssistantOverlay` with `dockedOnly` inside the drawer, dynamically resizing `SheetContent` to `lg:max-w-[72rem] lg:pr-[400px]` and manually intercepting `onEscapeKeyDown`.
  - Editing state is local `useState` (`metrics-tab.tsx:99-102`), so neither "Add metric" nor "Edit metric X" has a URL, and browser Back exits the entire Data Product instead of returning to the Metrics tab.
  - `SqlEditor` inside the cramped drawer is passed `catalog={null}`, disabling SQL autocomplete.
- Similarly, [tables-view.tsx](../../../../apps/web/components/data-products/metrics/tables-view.tsx) hijacks the tab body via `?tab=metrics&view=tables` with a custom ghost `<ArrowLeft>` button instead of a proper nested route with breadcrumbs.

### Target Pattern — Match Every Other Create/Edit Flow in Classifyre

Classifyre already has a clean, battle-tested architecture for create/edit pages (`data-products/create/create-data-product.tsx`, `data-products/editor/edit-data-product.tsx`, `workflows/new-workflow-page.tsx`, `sources/new`, `settings/agents/new`):

#### 1.1 Routes & Breadcrumbs
Add dedicated child routes under `/data-products/[id]/`:
- `/data-products/[id]/metrics/new` — Add metric
- `/data-products/[id]/metrics/[metricId]/edit` — Edit metric (accepts metric `id` or `name`)
- *(Optional, recommended)* `/data-products/[id]/metrics/tables` — Tables and keys canvas (gives the canvas full viewport height with proper breadcrumbs instead of swapping the tab body)

Update breadcrumb plumbing (exact precedent already exists for nested `scans` in `lib/breadcrumbs.ts:38-48`):
- [apps/web/lib/breadcrumbs.ts](../../../../apps/web/lib/breadcrumbs.ts#L38-L48):
  ```ts
  if (segments[0] === "data-products" && index === 2 && segments[2] === "metrics") {
    return `/data-products/${segments[1]}?tab=metrics`;
  }
  ```
  Produces clickable crumbs: `Data Products › Orders › Metrics › Add metric` and `Data Products › Orders › Metrics › Net revenue › Edit`.
- [apps/web/components/app-header.tsx](../../../../apps/web/components/app-header.tsx#L46-L95): add `"metrics"` (and `"tables"` if routed) to `pageLabel()`.
- [apps/web/lib/route-titles.ts](../../../../apps/web/lib/route-titles.ts): register document titles for the new routes (`route-titles.spec.ts` + `breadcrumbs.spec.ts`).
- [apps/web/ia/map.md](../../../../apps/web/ia/map.md): register the new child pages so `ia-map.spec.ts` passes.

#### 1.2 Page Layout with `VerticalStepperNav` & `StickyActionToolbar`
Reuse existing Classifyre form building blocks directly:
- **Header:** `<DetailBackButton fallbackHref={href(\`/data-products/${id}?tab=metrics\`)} />` + `<PageTitle title={...} description={...} />` + `useEntityDocumentTitle(...)`.
- **Body:** `<GovernanceSteps>` ([governance-steps.tsx](../../../../apps/web/components/governance/governance-steps.tsx#L25-L121)) — automatically renders sticky `<HorizontalStepperNav>` on `< md`, stacked `<StepCard>` sections, and sticky right-hand `<VerticalStepperNav>` (`md:sticky md:top-6 md:w-44 lg:w-52`) with `IntersectionObserver` scroll-spy and completion checkmarks!
- **Footer:** `<StickyActionToolbar>` ([sticky-action-toolbar.tsx](../../../../apps/web/components/sticky-action-toolbar.tsx#L50-L139)) — sticky bottom bar with `Cancel`, `Check`, `Save draft`, inline error notice, and `Ask AI` launcher (now using normal page-level floating/docked assistant — deleting the entire `dockedOnly` Sheet workaround in `embedded-assistant.tsx`!).

```text
‹ Back to Orders · Metrics
Data Products › Orders › Metrics › Add metric

ADD METRIC                                                               [ Ask AI ]
Define a calculation over the output ports of Orders.

┌──────────────────────────────────────────────────────────┐   STEPS
│ 1 · BASICS                                               │   ● Basics
│ Label [ Net revenue          ]   Name  net_revenue       │   ○ Calculation
│ Meaning [ Net amount of all order lines, before returns ]│   ○ Display
│ Glossary term [ Net revenue × ]                          │   ○ Check & access
├──────────────────────────────────────────────────────────┤
│ 2 · CALCULATION                                          │
│ [ Simple ]  [ SQL formula ]   (ChoiceTiles)              │
│ Table [ Order lines ▾ ]  Key ✓ order_line_id             │
│ [ Sum ▾ ] of [ net_amount ▾ ]                            │
│ Only where: [ status ▾ ] [ is ▾ ] [ paid ] [ + ]         │
│ (Formula mode: full-width SqlEditor WITH catalog         │
│  autocomplete + side-by-side table/column reference)     │
├──────────────────────────────────────────────────────────┤
│ 3 · DISPLAY                                              │
│ Unit [ EUR ▾ ]  Format [ Currency ▾ ]  Decimals [ 2 ]    │
│ Better when: ( Higher ) ( Lower ) ( Neither )            │
├──────────────────────────────────────────────────────────┤
│ 4 · CHECK & ACCESS                                       │
│ ✓ Calculated: 1,284,310.55 EUR   ✓ Key checked (unique)  │
│ ! Readers with masked amounts get no number: 1 of 4 grp  │
└──────────────────────────────────────────────────────────┘
════════════════════════════════════════════════════════════
[ Cancel ]                               [ Check ]  [ Save draft ]   (StickyActionToolbar)
```

---

## 2. Metrics Table vs Standard Classifyre Tables (Eliminating `MetricSheet`)

### Exact Gaps vs Standard Tables (`assets-table.tsx`, `data-products-table.tsx`, `findings-table.tsx`)

| Aspect | Standard Classifyre Tables | Current [metrics-table.tsx](../../../../apps/web/components/data-products/metrics/metrics-table.tsx) & [metrics-tab.tsx](../../../../apps/web/components/data-products/metrics/metrics-tab.tsx) | Required Fix |
| --- | --- | --- | --- |
| **Sorting** | `SortHeadButton` (`data-table-parts.tsx:73`) with URL-persisted `sort`/`order` | **None** — all headers use static `HintHead` (`metrics-table.tsx:38-52`) | Add `SortHeadButton` on Metric (`label`), Table, Unit, and For you (`readiness`), persisted via `metric_sort` / `metric_dir` URL params |
| **Pagination & Footer** | `DataTableFooter` (`data-table-footer.tsx`) showing `1–N of M`, page size, pagination | **Completely missing** (violates `patterns.md:49` and `05-web.md §9`) | Add `DataTableFooter` (metrics cap is 200 per product, so client-side paging with page-size selector keeps the table fast and consistent) |
| **Expandable Details (No Drawer)** | [assets-table.tsx](../../../../apps/web/components/assets-table.tsx#L1255-L1276) uses leading chevron button (`w-8`) expanding an inline `<TableCell colSpan={...} className="p-0 bg-muted/15">` sub-row / subtable | **None** — entire row clicks open `MetricSheet` drawer (`metrics-table.tsx:58-61`) | **Delete `MetricSheet`!** Put compact metric info right in the table + expandable sub-row (see layout below) |
| **Row Actions** | Trailing actions column (`patterns.md:57`: *"Row actions come last. More than two go in a menu"*) | **None** — users must open the drawer just to click Try it / Edit / Remove | Add trailing Actions column: `Try it` button + `Edit` link (`/data-products/[id]/metrics/[id]/edit`) + overflow menu (`Copy API call`, `Remove`) |
| **Outer Border & Density** | `<DataTableScroll>` directly (card surface, subtle table border) | Extra `<div className="hidden rounded-[4px] border-2 border-border md:block">` (`metrics-table.tsx:33`), making it visually heavier/different from every other table | Remove the extra `border-2` wrapper; render `<DataTableScroll>` identically to `data-products-table.tsx` and `assets-table.tsx` |
| **Filter Toolbar** | Debounced `SearchInput` (300ms); `ToggleGroup` for mode toggles (`data-product-storefront.tsx:465-479`); `Select`/`MultiSelect` | Un-debounced `SearchInput` calling `setParams()` on **every keystroke** (`metrics-tab.tsx:287-290`); raw `<Button>` for `Ready for me`; Table `<Select>` has no option for multi-table (`table: null`) metrics | Debounce `SearchInput` (300ms), use `ToggleGroup` (`All` \| `Ready for me`), add a `"Several tables"` option in the Table filter when multi-table metrics exist |
| **Loading / Updating** | Table-shaped skeleton + `<DataTableUpdating>` veil (`data-table-parts.tsx:127`) | Generic `<Skeleton className="h-14">` blocks (`metrics-tab.tsx:136-142`); no updating veil | Add `MetricsTableSkeleton` matching columns + `<DataTableUpdating>` |
| **Truncation & Mobile** | Truncated descriptions wrapped in `<Tooltip>`; horizontal scroll via `<DataTableScroll>` | `line-clamp-2` without `<Tooltip>`; separate mobile `<ul>` (`metrics-table.tsx:101-123`) drops `name`, `table`, and `unit` | Wrap truncated description in `<Tooltip>`; keep responsive table or retain key facts (`table`, `unit`, `name`) on mobile |

### How Small Metric Info Moves Out of `MetricSheet` Into the Main Table + Expandable Sub-Row

Look at everything `metric-sheet.tsx` currently displays — none of it justifies a modal slide-over drawer:
1. **Main table columns** (following `ia/objects.md` order + compact scannability):
   - `[▸]` Expand chevron (`w-8`)
   - **Metric** (Label + `code` name + draft change badge + optional Glossary term pill/link right inline!)
   - **Meaning** (Description, `line-clamp-2` with `<Tooltip>`)
   - **Table** (Port label or "2 tables")
   - **Unit** (`EUR`, `%`, `–`)
   - **For you** (`ReadinessBadge` — plus compact inline tooltip/hint if refused)
   - **Actions** (`Try it` button · `Edit` link · `⋯` `Remove` / `Copy call`)
2. **Expandable Sub-Row** (clicking `[▸]` or the row — exact `assets-table.tsx:1456-1468` `bg-muted/15` pattern, with URL param `?metric=<name>` still auto-expanding that row so deep links keep working!):
   - **Calculation:** Human-readable simple summary (`Sum of net_amount, where status is paid`) or syntax-highlighted SQL `<pre>`, OR `"Uses a column you may not read"` (R5).
   - **Can be grouped by:** Compact inline table/chips grouped by port (`Customers: region, segment · Order lines: order_date, status`) — zero scrolling or drawer needed.
   - **Readiness & Access detail** (shown when `refused` / `no_access` / `ready_filtered`): exact reason sentence + the two required next steps (*Ask the owner for clear access* / *Publish an aggregated port*) + `Request access` button when `no_access` (fixing the `05 §6` omission!).
   - **Governance line:** Glossary term link (if linked) · Better when (`Higher` / `Lower`) · Last changed (`v1.2.0 · Alice · 2 days ago`).

```text
  ▸  METRIC ⇅             MEANING                      TABLE ⇅       UNIT ⇅  FOR YOU ⇅            ACTIONS
  ▾  Net revenue          Net amount before returns    Order lines   EUR     ● Ready              [ Try it ] [ Edit ] [ ⋯ ]
     net_revenue · 🏷 Net revenue
     ┌─────────────────────────────────────────────────────────────────────────────────────────────────────────────────────┐
     │ Calculation      Sum of net_amount where status is paid                                                             │
     │ Can group by     Order lines: order_date, status  ·  Customers: region, segment                                     │
     │ Metadata         Better when: higher  ·  Changed in v1.2.0 by Alice (2 days ago)                                    │
     └─────────────────────────────────────────────────────────────────────────────────────────────────────────────────────┘
  ▸  Returned amount      Net amount sent back         Returns       EUR     ◐ Ready, your rows   [ Try it ] [ Edit ] [ ⋯ ]
  ▸  Average basket       Net revenue per order        Order lines   EUR     ○ Not with access    [ Request access ] [ ⋯ ]
```

**Also fix sibling tables on this branch:**
- [glossary/model/model-list.tsx](../../../../apps/web/components/glossary/model/model-list.tsx#L45-L59) and [glossary/model/term-properties.tsx](../../../../apps/web/components/glossary/model/term-properties.tsx#L218-L244) both use raw `<TableHeader>` + `<TableHead>` + `MICRO_LABEL`, bypassing `data-table-parts.tsx` and `data-table-footer.tsx` (repeating open gap `IA-17`). Migrate both to `data-table-parts.tsx` (with `SortHeadButton` and `DataTableFooter`).

---

## 3. "Try it" UX Critique, Research & Redesign

### 3.1 Why Current `TryIt` (`try-it.tsx`, 842 lines) Feels Bolted-On

1. **Placement feels arbitrary:** Sitting as a bare `<section>` below `MetricsTable` inside `space-y-8` (`metrics-tab.tsx:383-397`). With 6+ metrics, it is pushed below the fold — readers see a static catalog first even though `05-web.md §1` says *"A reader comes for a number... The Metrics tab puts the number first."*
2. **Broken cross-interaction & stale-result BUG:**
   - Clicking a metric → opens drawer → click "Try it" → closes drawer → `setTimeout(() => tryRef.current?.scrollIntoView(...), 350)` (`metrics-tab.tsx:408-418`).
   - **Live bug (`try-it.tsx:448-466`):** `TryIt` never resets `answer`/`error` when the `question` prop changes externally! Calculating Metric A, then clicking "Try it" on Metric B updates the Show chips to Metric B while **still displaying Metric A's chart and total underneath**.
3. **Cold, empty feel on arrival:** Pre-fills the first ready metric (`firstQuestion` in `lib/product-metrics.ts:392-397`), but shows only a single muted text line (`try.intro`) until the user manually clicks `Calculate` — even when the user just clicked a `Try it` button specifically to calculate that metric!
4. **Cluttered controls & broken ergonomics:**
   - `Calculate` button is shoved onto the right side of the `Only` (filters) row (`try-it.tsx:736-756`), wrapping awkwardly when 2+ filter chips are added. No `Cmd/Ctrl+Enter` shortcut.
   - `FilterPopover` (`try-it.tsx:86-217`) uses a non-searchable `<Select>` instead of `OptionPicker`, gives **zero explanation** for disabled columns (violating `patterns.md:83`), leaves `op` stuck on `"gte"` when switching from a date column to a text column (`try-it.tsx:134`), and cannot edit existing filter chips (must delete and re-add).
5. **Reinvented, inferior result surface:**
   - Hand-rolls a plain `<Table>` (`try-it.tsx:359-399`) hard-sliced to 500 rows with **no truncation warning, no sorting, no search, and no pagination**, even though `components/data-query/results-grid.tsx` already exists (and `data-products/editor/try-output.tsx:66` reuses it!).
   - `asTable` (`Chart | Table` toggle) is local state inside `AnswerView` (`try-it.tsx:274`) which unmounts whenever `calculate()` runs (`setAnswer(null)`), wiping the user's Table preference every time!
   - Silent chart-to-table fallback (`shapeOf()` in `lib/product-metrics.ts:471-496`) gives no hint why Chart is unavailable (e.g., mixed units or >1 group).
   - Missing `FeatureOffNotice` (`05-web.md §6`) and missing the two required masked-refusal next steps (*Ask the owner* / *How to publish totals*).

### 3.2 Industry Best-Practice Research (dbt MetricFlow, Cube Playground, Looker Explore, Atlan/OpenMetadata)

Synthesizing established semantic-layer explorer patterns:
1. **Separate "Browse Catalog" from "Explore/Calculate" OR pair them intentionally (never tack a workbench randomly under a scrolling table):**
   - **Cube Playground & Looker Explore:** Treat metric exploration as a primary interactive workbench with a **metric/dimension picker rail** on the left (or compact top query builder bar with pills for **Metrics**, **Group by**, **Filters**, and a prominent sticky **Time Grain** anchor) and the **live visualization/table + SQL/API inspector** dominating the main canvas.
   - **dbt Semantic Layer / MetricFlow Explorer & OpenMetadata:** Provide **quick-start presets / pre-populated KPI summary cards** so users never stare at an empty box, paired with constrained dimension pickers that explain *why* incompatible dimensions are disabled (Classifyre already does this well in `OptionPicker` — just missing in `FilterPopover`).
   - **Auto-calculation vs. Explicit Run (critical governance trade-off for Classifyre):**
     - In lightweight/cached BI tools (Cube with pre-aggregations), debounced auto-run feels magical.
     - In **Classifyre**, every metric query spawns a governed DuckDB execution through `QueryRunService`, hits real customer databases/S3, respects concurrency caps, and writes an **audit log entry** (`query_runs`).
     - Therefore, the best practice for Classifyre is a **hybrid two-tier immediacy model**:
       1. **Zero-cost immediate numbers on landing (no surprise query):** Optionally show the owner's last checked headline value ONLY if appropriate — *wait: R2/R5 says never show another person's checked value because masks/row filters differ per reader!* Instead, **never** display someone else's cached value; **do** pre-select smart defaults (first ready metric + default time column by month, OR quick-start preset chips like *"Net revenue by month"*, *"Net revenue by region"*).
       2. **Auto-calculate on explicit intent:**
          - Opening the **Metrics** tab passively does **NOT** fire a background query (preserving audit log honesty and avoiding unwanted DB load when someone just wants to check definitions or click Edit).
          - **Clicking `Try it` on any metric row** OR **switching into the `Explore` view / opening the Explorer** immediately pre-populates that metric (+ smart default time grain / top groupable dimension) **and triggers calculation automatically** with a live progress indicator and `Cancel` button!
          - Once inside the Explorer, editing pills shows a clear dirty badge (`Changed — press ⌘↵ or Calculate`) or offers an opt-in `Auto-run` toggle (off by default for heavy remote sources, on for fast interactive exploration).
   - **Shareable query state:** Encode the active explorer query (`metrics`, `groupBy`, `filters`) in URL params so copying the link shares the exact explored slice with a teammate.
   - **Developer/AI handoff as a subtle tab/popover:** Keep `Chart | Table | SQL | API & AI` cleanly grouped in the result header bar rather than cluttering the footer.

### 3.3 Placement Options Compared

| Option | Layout | Pros | Cons |
| --- | --- | --- | --- |
| **Option A — Two sub-views in Metrics tab: `Metrics` \| `Explore` (Recommended)** | Segmented `ToggleGroup` (or `tab-card` / sub-tabs) at the top of the Metrics tab: **Catalog** (the standard sortable, expandable `MetricsTable`) and **Explore** (full-width `MetricExplorer` workbench with smart defaults + auto-calculate on entry). Clicking `Try it` on any table row switches cleanly to `Explore` with that metric pre-selected and **immediately calculates**. | • Zero scrolling past the table, zero `setTimeout` scroll hack.<br>• Gives `Explore` full-width breathing room for chart + `ResultsGrid` + filter bar (just like Cube Playground / Looker Explore).<br>• Keeps `Catalog` crisp, fast, and 100% consistent with every other table in Classifyre.<br>• Respects `05-web.md §1` ("no new sidebar item") and `patterns.md` (no extra top-level tab beyond 6).<br>• URL-addressable: `?tab=metrics&mode=explore&...` | • Readers cannot see the full table and chart simultaneously (solved by a compact searchable metric picker / quick-switch pills inside `Explore`). |
| **Option B — Compact Explorer Panel ABOVE the Table (Collapsible)** | A clean card at the top of the Metrics tab pre-populated with smart defaults (collapsed by default to a 1-row quick bar `"Explore metrics: [ Net revenue × ] by [ Order date · month ] [ Calculate ]"`, expanding smoothly when clicked or when `Try it` is clicked on a row). | • Visible immediately above the fold without switching views.<br>• Readers still see the table underneath. | • When expanded with chart + `ResultsGrid`, pushes the table far down the page.<br>• Dual filter bars (Explorer controls + Table filter bar) stacked vertically look noisy. |
| **Option C — Dedicated Sub-Route `/data-products/[id]/metrics/explore`** | Full tool page (`patterns.md` **tool** type) linked from a top-right `Explore metrics` button and each row's `Try it` action. | • Maximum screen height for charts/tables.<br>• Matches dedicated pages for create/edit. | • Extra route transition just to run a quick metric check; loses the parent Data Product header/tabs context (`patterns.md:54` prefers keeping the owner's header and tabs). |

**Recommendation: Option A (`Catalog` \| `Explore` mode switch inside the Metrics tab, plus a prominent `Explore metrics` button for readers in the tab toolbar).**

```text
 Overview   Output ports (3)   Metrics (4)   Access   Activity   Versions (5)
──────────────────────────────────────────────────────────────────────────────────────────
 [ Catalog (4) | Explore ]                                    [ Ask AI ] [ ⋯ ] [ + Add metric ]

 (When "Explore" is active — auto-runs on entry from a row's "Try it" or "Explore" click)
 ┌─ QUERY ────────────────────────────────────────────────────────────────────────────────┐
 │ Metrics   [ Net revenue × ] [ Return rate × ] [ + Add metric ]                         │
 │ Group by  [ Order date · Month ▾ × ] [ Region × ] [ + Add column ]                     │
 │ Filters   [ Order date ≥ 2026-01-01 × ] [ + Add filter ]                               │
 ├────────────────────────────────────────────────────────────────────────────────────────┤
 │ Quick starts:  Net revenue by month · Return rate by region    [ ⌘↵ Calculate ]       │
 └────────────────────────────────────────────────────────────────────────────────────────┘
 ┌─ RESULT ───────────────────────────────────────────────────────────────────────────────┐
 │ ⓘ For the rows you may read (Returns).   [ Chart | Table | SQL ]  [ Open in Query ]   │
 │                                                                   [ Export ▾ ] [ Copy ]│
 │   ... EChartBox (with clear hint if chart N/A) OR reused ResultsGrid (sort/search/pg)  │
 └────────────────────────────────────────────────────────────────────────────────────────┘
```

### 3.4 Concrete Technical Fixes for `TryIt` / `MetricExplorer`
1. **Fix stale-answer bug immediately:** Track a canonical key of `question` (or run an `AbortController` + reset `answer`/`error` in `useEffect` whenever `question` changes externally; trigger `calculate()` automatically when `autoRunToken` increments from a row's `Try it` click).
2. **Reuse `ResultsGrid` (`components/data-query/results-grid.tsx`):** Replaces the stripped-down 500-row `<Table>` slice with full sorting, search, pagination, and truncation notice — matching `data-products/editor/try-output.tsx:66`.
3. **Move `asTable` (`viewMode: "chart" | "table" | "sql"`) up to `MetricExplorer` state** so it persists across recalculations. Show a small muted note when Chart is disabled (`"Chart is shown for up to 4 metrics with the same unit and 1 group"`).
4. **Upgrade `FilterPopover`:** Replace `<Select>` with shared `<OptionPicker>` so columns are searchable AND disabled columns render their `disabledReason`; reset `op` when switching column types; allow clicking an existing filter chip to edit it inline; move `Calculate` onto its own bottom-right action row with `⌘↵` / `Ctrl+Enter`.
5. **Restore missing governance states:** Render `FeatureOffNotice` when Data Query is unavailable; show the two masked-refusal next-step actions (*Ask the owner* / *How to publish totals*) on `metric_masked` / `metric_key_masked` errors; add loading/disabled state to `ExportMenu` while exporting; guard `finishedAt`/`startedAt` nullability in duration math.

---

## 4. Unifying Duplicated Publish Dialogs, Banners & Shared Primitives

1. **Unify `PublishMetricsDialog` into `PublishVersionDialog`:**
   - PRD `05-web.md §9` explicitly planned to reuse `publish-version-dialog.tsx` (`New: –`). Instead, the branch created a 292-line duplicate [publish-metrics-dialog.tsx](../../../../apps/web/components/data-products/metrics/publish-metrics-dialog.tsx) and rendered **two stacked "Unpublished" banners** (`dp-unpublished` + `UnpublishedMetrics`) on [data-product-detail.tsx](../../../../apps/web/components/data-products/data-product-detail.tsx#L419-L453).
   - **Fix:** Unify into one unpublished banner (showing `"Unpublished changes: 1 output port, 2 metrics"` with clear action buttons or a unified `PublishVersionDialog` that handles `kind: "ports" | "metrics"` — sharing `Dialog`, `PreviousVersionChoice`, `ConsumersPanel`, summary input, and version-bump badge with zero duplication).
2. **Promote shared primitives out of feature folders:**
   - Move `OptionPicker` (`components/data-products/metrics/column-picker.tsx`) → `components/option-picker.tsx` (pass `emptyLabel` instead of hardcoding `dataProducts.metrics.try.nothingToPick`), breaking the inverted import in `glossary/model/model-words.tsx:8`.
   - Move `PickedChip` (`components/data-products/metrics/key-field.tsx`) → `components/picked-chip.tsx` (or `@workspace/ui`).
   - Move `ConfirmDialog` (`components/data-products/confirm-dialog.tsx`) → `components/confirm-dialog.tsx` and reuse it in `glossary/model/term-properties.tsx:391-422` instead of hand-rolling `AlertDialog`.
   - Reuse `ChoiceTiles` (`components/choice-tiles.tsx`) for `MODEL_KINDS` in `glossary/term-editor-dialog.tsx:266-305`.
3. **Update `05-web.md` and `apps/web/ia/*` in the same PR:**
   - Update `docs/prd/semantic_layer/05-web.md` (§2 wireframes, §8 IA table, §9 Reuse table) to document the dedicated stepper pages, expandable-row `MetricsTable`, and `Catalog | Explore` workbench.
   - Update `apps/web/ia/map.md`, `apps/web/ia/patterns.md` (remove the "In a drawer Ask AI opens inside the drawer" exception once `MetricEditor` is a page!), and `apps/web/ia/objects.md` (Metric code paths).
