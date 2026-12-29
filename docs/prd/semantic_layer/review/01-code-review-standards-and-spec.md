# 01 · Code Review: Standards & Spec (`/code-review`)

Part of [Feature & Code Review](README.md). Follows the repo's two-axis `/code-review` methodology (Standards and Spec evaluated independently by parallel reviewers and reported side-by-side without merging or reranking).

- **Fixed point:** `origin/develop` (`ffcf8eef096f51786d2bab3d5489e31400ee773d`)
- **Diff command:** `git diff origin/develop...HEAD` (9 commits: `63d3a47d1`..`2d5caca67`)
- **Standards sources:** `AGENTS.md`, `CLAUDE.md`, `CONTRIBUTING.md`, `docs/architecture/{README,gaps}.md`, `docs/adr/README.md`, `apps/web/ia/{README,patterns,objects,map,vocabulary}.md`, plus Fowler's _Refactoring_ ch.3 smell baseline.
- **Spec sources:** `docs/prd/semantic_layer/{README,01,02,03,04,05}*.md`.

---

## Standards

### Hard violations

- **C4 model not updated & component boundary crossed** (`AGENTS.md`, `docs/architecture/README.md` §For every change #5 & EA #11): `docs/architecture/model/components.c4` is untouched despite new cross-component edges: `ai -> governance` (`apps/api/src/assistant/assistant.service.ts:31`), `governance -> meaning` (`apps/api/src/data-products/product-semantics.service.ts:27`, `product-export.service.ts:2`, `product-import.service.ts:2`), and `meaning -> governance` (`apps/api/src/glossary/glossary-ossie.ts:2`, `apps/api/src/semantic/business-objects-mcp.ts:9`). Worse, `apps/api/src/glossary/glossary-model.store.ts:95-123` (`productsHolding`) runs raw SQL directly over `data_products` / `data_product_versions` JSONB internals (`$.tables.*.holds.termKey`) instead of calling a `governance` service.
- **In-memory background check & full-workspace scan** (`docs/architecture/README.md` EA #4, #5, #8; `ADR-0002`): `apps/api/src/data-products/product-semantics.service.ts:763-779` launches `void this.runCheck(...)` in-process inside the HTTP API pod (with up to 30s retry loops in `patiently`, `:1685`), leaving checks stuck `'running'` for 15 min on pod restart instead of using pg-boss. `apps/api/src/data-products/ossie-api.service.ts:55,94` calls `allForExport()` (resolving every product's catalog/ports) just to `.find()` one model by slug.
- **G-01 debt deepened** (`docs/architecture/gaps.md` G-01): `data-products.service.ts` (+307 lines in diff; now 9,093 lines) and `mcp-server.factory.ts` (+77 lines) grew without splitting, alongside new 1,711-line and 1,208-line files.
- **Web IA patterns bypassed** (`apps/web/ia/patterns.md` §Lists, §Forms with steps, §Tab/drawer/page): `apps/web/components/glossary/model/model-view.tsx:62-65,136-146` uses raw `window.location.search`/`history.replaceState` instead of `lib/url-filters.ts`, omits search `query` from the URL, and hand-rolls search input instead of `SearchInput`. `apps/web/components/glossary/model/term-properties.tsx:216-243` and `model-list.tsx:45-59` skip `data-table-parts.tsx` (repeating IA-17). `metric-editor.tsx` (817L) puts a multi-section create/edit form in a `Sheet` instead of a dedicated stepper page (`patterns.md:19-43`).
- **Strict typing & HTTP media-type case** (`CLAUDE.md` TypeScript strict): `apps/api/src/data-products/metrics-mcp-tools.ts:35` uses `(args: any)`. `apps/api/src/data-products/ossie-api.controller.ts:180` matches `Content-Type` case-sensitively.

### Judgement calls (code smells)

- **Divergent Change**: `product-semantics.service.ts` (1,711 lines, 7 responsibilities), `product-semantics.ts` (1,208 lines, 6 concerns), `product-ossie-import.ts:384-723` (`planImport`, 340 lines), `apps/cli/src/query/semantic/model.py` (716 lines), and `try-it.tsx` (842L) / `metric-editor.tsx` (817L) / `tables-view.tsx` (690L) / `product-metrics.ts` (766L).
- **Duplicated Code**: metric enums/types copied 3× (`product-semantics.ts:10-140`, `apps/web/lib/product-metrics.ts:55-148`, `packages/schemas/src/assistant.ts:304-345`); `same`/`sameJson` (`product-semantics.ts:959`, `product-metrics.ts:241`); `checkMetrics` vs `checkWorkflow` (`assistant.service.ts:445-605`); snake/label formatters (`product-semantics-sql.ts:116`, `product-ossie-import.ts:104`, `glossary-ossie.ts:36`, `glossary-ossie-import.ts:66`); date regex `/date|time/i` (`tables-view.tsx:157`).
- **Feature Envy / Shotgun Surgery**: `glossary-model.store.ts:95-123` hardcoding `data_products` JSONB paths; bidirectional `glossary/model/model-words.tsx:10` ↔ `data-products/metrics/tables-view.tsx:46`.
- **Mysterious Name**: `column-picker.tsx` exports generic `OptionPicker` (with hardcoded `dataProducts.metrics.try.nothingToPick` at `:50`) used by glossary; `open_` (`metrics-import-dialog.tsx:86`), `each` (`business-objects-mcp.ts:242`), `verb` (`glossary-model.service.ts:305`).
- **Primitive Obsession**: `SemanticsDraftDto.semantics` typed as `Record<string, unknown>` (`product-semantics.dto.ts`), forcing `as unknown as Semantics` (`product-metrics.ts:154`); `Column.family` / `Condition.op` as bare `str` (`apps/cli/src/query/semantic/model.py:98,149`).
- **Speculative Generality**: unused `kind` parameter in `assertCountable(kind, document)` (`apps/api/src/standards/ossie-read.ts:285`).

---

## Spec

### Missing or partial

- **Post-publish key quality rule (`01 §3`)** — *"After publishing, the page offers a quality rule (`duplicateValues`, G-4) that keeps watching the key."* (Also `README §8`.) Absent from both API and Web (`publish-metrics-dialog.tsx`, `metrics-tab.tsx`), and not noted in `§10`.
- **Certification checklist line (`README §9`)** — *"Should certification ask for a description on every metric? Recommended: yes, as one line in the existing checklist, from phase 3."* `certificationGate` in `data-products.service.ts` was not updated (publishing itself already enforces descriptions).
- **Request access in metric detail (`05 §6`)** — *"No access | 'Request access', the same button as at the top."* Present in `TryIt` (`try-it.tsx:480`), but missing inside `MetricSheet` (`metric-sheet.tsx`) when inspecting a `no_access` metric.
- **Intentional deviations documented in `§10`** — Port releases cannot fix broken metrics in the same release (`01 §5` → `409 METRICS_WOULD_BREAK` or `drop_broken`); link suggestions skip port SQL joins (`01 §3`); separate `publish-metrics-dialog.tsx` instead of `publish-version-dialog.tsx` (`05 §2`); no `FeatureOffNotice` (`05 §6`); `agent_ask.py` not yet run against a live LLM (`README §7`).

### Not asked for (scope creep)

- **Unrelated consumer-count bug fix** (`consumers-panel.tsx:41`, `changelog.d/who-uses-this-count.fixed.md`) bundled into commit `72e57182b`.
- **16-file `development/metrics-lab/` harness** committed to the repository alongside the requested tests (`02 §7`, `04 §7`, `05 §10`).
- **All 7 UI/API languages** translated up front where `05 §7` asked for *"English and German in the same commit"*.

### Implemented with bugs / edge-case flaws

- **Multi-upstream masking leak (`R2`, `02 §3`)** — *"If the reader's masks could change a number, there is no number but a sentence that says why."* `arrivingMasks()` (`data-product-resolver.ts:138-140`) drops upstream masks when *any* upstream column is unmasked (`if (masks.some((mask) => !mask)) return []`), letting derived columns combining masked + clear inputs pass as clear.
- **Model-level vendor extensions stripped on publish (`04 §4`)** — *"Unknown extensions of other vendors are kept and exported again."* `product-ossie-import.ts:378` keeps `semantics.extensions`, but `withCheck()` (`product-semantics.service.ts:1554`), `withoutBroken()` (`product-semantics.ts:968`), and `withProposal()` (`metrics-proposal.ts:190`) omit top-level `extensions`.
- **Foreign-dialect SQL lost after closing import dialog (`04 §4`)** — *"Formulas in another dialect are shown as they are and marked has to be rewritten."* `product-ossie-import.ts:816-891` puts the expression only in transient report `notes` (`other_dialect`) and saves `{ kind: 'formula', sql: '' }`; nothing persists it in the draft.
- **Check preview falsely flags hash-safe groups (`R2`, `05 §2`)** — *"the owner learns before publishing who will not get a number."* `runCheck()` passes raw draft `semantics` (`keyChecked: null`) to `refusedTo()` (`product-semantics.service.ts:973,1013`), forcing `keyHashSafe: false`.
- **Omitted mapping items uncounted (`R9`)** — *"What was left out is counted, not named."* `product-export.service.ts:186-201` discards `mapping.leftOut` from `buildOssieMapping()`.
- **Legacy MCP tools can still edit/deprecate approved business objects (`R7`, `03 §4 B5`)** — *"Agents never change what a person approved."* `glossary.service.ts:668` stops `upsert_glossary_term` from approving drafts, but still permits overwriting approved objects' fields (it passes `origin: 'OPERATOR'`), and `deprecate_glossary_term` (`semantic-mcp-tools.ts:461`) can deprecate them.

---

**Two-axis summary:** **Standards** — 5 hard violations + 6 smell families (worst: undocumented `meaning -> governance` raw-SQL boundary breach & in-process unawaited check promises violating EA #4/#5/#11); **Spec** — 4 missing/partial + 3 scope-creep + 6 implementation bugs (worst: multi-upstream `arrivingMasks()` leak violating R2 and MCP mutation/deprecation of approved business objects violating R7/B5).

---

## Appendix A — Standards Verification & Refactoring Blueprint

### Verified passing checks
- **Prisma migrations (`CLAUDE.md`):** `20261227200000_data_product_semantics/migration.sql` and `20261227210000_glossary_properties/migration.sql` are hand-written, idempotent, and use `CREATE TYPE ... AS ENUM` (no `ALTER TYPE ... ADD VALUE` in the same transaction).
- **Governed reads (`EA #2`, `ADR-0007`):** `QuerySession._compile_metrics()` (`apps/cli/src/query/session.py:1013-1027`) runs `guard.check()` before lowering and routes compiled SQL through `QuerySession._run_sql()` (`gate.py`, views, masks, row filters, audit).
- **i18n (`CLAUDE.md`):** All 7 languages (`de`, `en`, `es`, `fr`, `it`, `pl`, `sv`) updated symmetrically in `apps/api/src/i18n/` and `apps/web/i18n/`; `packages/i18n/glossary.json` updated; no forbidden strings (`Successfully`, `Please`, stray `!`).
- **Route & capability security (`ADR-0005`):** New controllers use `@SignedInOnly()` + `@Requires(...)` / `@AccessArea(...)`; completeness specs updated; `maintenance.datasets.ts` protects `glossary_properties`.
- **Changelogs (`CONTRIBUTING.md`):** 8 fragments under `changelog.d/`.

### Concrete refactoring targets for Standards findings
1. **Remove raw SQL cross-component reach (`glossary-model.store.ts:95-123`):** Extract `productsHolding(keys)` into a read-only method in `data-products` (injected via an interface or token, matching how `mcp-server.factory.ts:1219` injects `heldObjects`).
2. **Split `ProductSemanticsService` (1,711L) and `product-semantics.ts` (1,208L):**
   - Services: `ProductSemanticsReadService`, `ProductSemanticsDraftService`, `ProductSemanticsCheckService`, `ProductSemanticsSuggestionsService`.
   - Pure modules: `semantics-types.ts`, `semantics-validate.ts`, `semantics-graph.ts`, `semantics-diff.ts`, `semantics-readiness.ts`.
3. **Deduplicate shared metric schemas:** Extract shared metric constants/types (or Zod schemas) into `packages/schemas/src/metrics.ts`, consumed by `packages/schemas/src/assistant.ts`, `apps/api`, and `apps/web`. Replace `Record<string, unknown>` in `SemanticsDraftDto` / `SaveSemanticsDraftDto` with typed OpenAPI DTOs to eliminate `as unknown as Semantics` casts.
4. **Deduplicate assistant proposal loop (`assistant.service.ts:445-605`):** Extract `runProposalCheck<TAction, TResult>(...)` shared by `checkWorkflow` and `checkMetrics`.
5. **Normalize SQL quoting & identifier helpers:** Quote `table.sqlName.map(quoted).join('.')` in `product-semantics-sql.ts:38,50`; unify `metricName`/`spelledOut`/`spoken` into one shared helper; replace ad-hoc `/date|time/i` in `tables-view.tsx:157` with `isTimeType` (or `column.isDate` from DTO).
6. **Fix `ossie-api.controller.ts:180` & `metrics-mcp-tools.ts:35`:** Compare `sent.trim().toLowerCase()` for RFC 9110 case-insensitive media types; replace `(args: any)` with a typed generic or `never`.
7. **Fix `model-view.tsx` URL handling:** Replace `window.location.search` / `window.history.replaceState` (`model-view.tsx:62-65,136-146`) with `useUrlParams()` from `lib/url-filters.ts`, sync `query` into the URL, and reuse `<SearchInput />`.
8. **Clean minor smells:** Rename `column-picker.tsx` → `components/option-picker.tsx` (removing hardcoded `dataProducts.metrics.try.nothingToPick`), move `useModel` to `lib/glossary-model.ts`, rename `open_` → `unmatchedTables`, `each` → `proposeProperties`, `verb` → `resolveCustomRelation`, add `Literal` types for `Column.family` / `Condition.op` in `model.py:98,149`, remove unused `kind` in `ossie-read.ts:285`.

---

## Appendix B — Spec Findings Detailed Evidence

### B.1 `arrivingMasks()` multi-upstream leak (`R2`)
- **File:** [data-product-resolver.ts](../../../../apps/api/src/data-query/data-product-resolver.ts#L136-L142)
- **Code:**
  ```ts
  return port.described.flatMap(({ name, transform, upstreams }) => {
    if (transform === 'AGGREGATED' || !upstreams.length) return [];
    const masks = upstreams.map((up) => maskOf.get(key(up.assetId, up.column)));
    if (masks.some((mask) => !mask)) return [];
    const mask = masks.find((one) => one !== 'hash') ?? 'hash';
    return [{ column: name, action: 'mask' as const, mask }];
  });
  ```
- **Failure mode:** A derived port column like `COALESCE(masked_amount, 0)` or `masked_amount + clear_fee` has `upstreams = [masked_amount, clear_fee]`, yielding `masks = ['redact', undefined]`. Because `masks.some((m) => !m)` is `true`, the function returns `[]` and tells `guard.py` the column arrives **clear**.
- **Fix:** Filter to defined masks (`const present = masks.filter(Boolean)`): if `present.length === 0`, return `[]`; otherwise propagate the strictest mask (`present.find((m) => m !== 'hash') ?? 'hash'`). Also evaluate whether `AGGREGATED` ports over masked columns (e.g., `SUM(redacted_amount)`) should also propagate a mask unless explicitly cleared.

### B.2 Legacy MCP tools mutating/deprecating approved business objects (`R7`, `B5`)
- **Files:** [semantic-mcp-tools.ts](../../../../apps/api/src/semantic/semantic-mcp-tools.ts#L434-L470), [glossary.service.ts](../../../../apps/api/src/glossary/glossary.service.ts#L668-L670), [glossary-proposals.service.ts](../../../../apps/api/src/semantic/suggestions/glossary-proposals.service.ts#L580-L584)
- **Verified nuance:** `decide_glossary_proposal` excludes `'PROPERTY'` from its Zod input enum (`semantic-mcp-tools.ts:331`), so MCP cannot directly call it for properties — **but** `GlossaryProposalsService.decide()` lacks a defense-in-depth `MCP_ACTOR` check on `kind === 'PROPERTY'` (`:580-584`). More critically, `upsert_glossary_term` passes `origin: 'OPERATOR', author: MCP_ACTOR`, which bypasses the `origin === 'AGENT'` guard (`glossary.service.ts:604`) and only locks `status` (`:668`), letting an MCP agent overwrite `definition`, `term`, `aliases`, `codes`, `key`, and `notes` on an `APPROVED` business object; `deprecate_glossary_term` has no `modelKind` guard at all.
- **Fix:** Reject `input.author === MCP_ACTOR` when targeting an existing `APPROVED` term with `modelKind !== null` in both `GlossaryService.upsert()` and `GlossaryService.deprecate()`, and add the `actor.name === MCP_ACTOR` guard to the `kind === 'PROPERTY'` branch of `GlossaryProposalsService.decide()`.

### B.3 `refusedTo()` always sees `keyChecked: null` (`05 §2`, `R2`)
- **File:** [product-semantics.service.ts](../../../../apps/api/src/data-products/product-semantics.service.ts#L973-L1018)
- **Failure mode:** `readDraftSemantics()` strips `keyChecked` to `null`. `runCheck()` stores fresh `hashSafe` results in local `tables` (`:911`) and `links` (`:978`), then passes raw `semantics` (with `keyChecked: null`) into `this.refusedTo(row.id, ports, semantics, metrics)`. Inside `readinessOf()` (`product-semantics.ts:1115`), `keyHashSafe` is always `false`, causing false refusals in the pre-publish group preview for any group with a hash-masked hash-safe key.
- **Fix:** Construct `const checked = withCheck(semantics, { ...started, tables, links, metrics });` and pass `checked` into `refusedTo()`.

### B.4 Dropped top-level `extensions`, lost foreign-dialect SQL, and discarded `mapping.leftOut`
- `withCheck()` ([product-semantics.service.ts](../../../../apps/api/src/data-products/product-semantics.service.ts#L1554-L1582)), `withoutBroken()` ([product-semantics.ts](../../../../apps/api/src/data-products/product-semantics.ts#L968-L1007)), and `withProposal()` ([metrics-proposal.ts](../../../../apps/api/src/data-products/metrics-proposal.ts#L190)) omit `...(semantics.extensions ? { extensions: semantics.extensions } : {})`.
- `planMetrics()` ([product-ossie-import.ts](../../../../apps/api/src/data-products/product-ossie-import.ts#L816-L891)) saves `{ kind: 'formula', sql: '' }` for non-Ossie dialects and never persists the original dialect/expression on `SemanticMetric` so the owner can see it in the metric editor after closing the import dialog.
- `ProductExportService.ossieFiles()` ([product-export.service.ts](../../../../apps/api/src/data-products/product-export.service.ts#L186-L201)) computes `mapping.leftOut` and never adds `mapping.leftOut.objects` / `mapping.leftOut.properties` into `out.leftOut`.

### B.5 Minor case-sensitivity & spec polish items
- `canGroup` (`product-semantics.service.ts:368`) checks `table?.key.join() === column.name` (case-sensitive) instead of `sameSet(table?.key ?? [], [column.name])`.
- `namedPorts` (`product-semantics.ts:754`) compares lowercased regex matches against un-lowercased `port.portName`.
- Missing post-publish `duplicateValues` quality-rule suggestion (`01 §3`, `README §8`), missing `certificationGate` metric-description check (`README §9`), missing `Request access` button in `MetricSheet` (`05 §6`), and unexecuted `development/metrics-lab/agent_ask.py` against a live LLM (`README §7`).
