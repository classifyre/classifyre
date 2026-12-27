# PRD OSI · Metrics and business objects with Apache Ossie

| | |
| --- | --- |
| **Status** | Built: all nine phases (2026-12-27), see §10 |
| **Size** | L: nine phases, one commit each, built as one programme |
| **Depends on** | [DP · Data Products](../DP-data-products.md), [DQ · Data query](../DQ-data-query.md) (gate, masks, row filters, query worker), [SL0–SL5 · Semantic layer](../SL0-semantic-layer-architecture.md) (glossary, bindings, review queue, map), [00 · Integration architecture](../00-integration-architecture.md) |
| **Research** | [Classifyre Apache OSSIE AI Integration](Classifyre%20Apache%20OSSIE%20AI%20Integration.md). Where it and this PRD differ, this PRD counts (§5) |
| **Standard** | [Apache Ossie](https://github.com/apache/ossie) (incubating), draft `0.3.0.dev0`, checked at commit `f04ba81` of 2026-12-26. There is no official release yet |

| File | Read it for |
| --- | --- |
| this file | why, decisions, rules, phases, risks |
| [01 · Metrics on Data Products](01-metrics-on-data-products.md) | what a metric is, how it is stored, checked and versioned |
| [02 · Asking for a metric](02-metric-queries.md) | the compiler, the mask rule, the API, AI agents |
| [03 · Business objects in the glossary](03-business-objects.md) | the ontology: objects, values, properties |
| [04 · Ossie files in and out](04-ossie-exchange.md) | export, import, the read-only API, other tools |
| [05 · Web](05-web.md) | screens, what is reused, what changes, information architecture |
| [examples/](examples/) | three Ossie files that pass the official validator |

## 1. Why

A Data Product gives people the right tables. It does not say how to calculate net revenue from them. Everyone writes that SQL again, in Power BI, in a notebook, in a prompt to an AI agent, and gets another number. The glossary has the definition as prose, which no tool can calculate.

Apache Ossie is an open format for exactly this: tables, keys, relationships, metrics, and above them the business concepts. dbt, Snowflake, Databricks and others have converters for it. If Classifyre speaks it, a metric defined here can be used there, and the other way round.

What Classifyre adds is what the format does not have: **a metric is calculated with the reader's own masks and row filters, and every read is logged.**

## 2. Goals and non-goals

**Goals**

1. The owner of a Data Product defines a metric once. People, AI agents and other tools get the same calculation.
2. A metric never shows more than the reader may read, and never returns a number that masks made wrong.
3. The glossary can say what a Customer *is*: its properties, what identifies it, how it relates to an Order.
4. Metrics and business objects leave and enter as valid Ossie files.
5. No new menu entry, no new right, no new service to run.

**Not now**

| Left out | Why |
| --- | --- |
| Metrics across several Data Products | Access, versions and ownership belong to one product. A product that reads other products covers most cases |
| Actions, write-back, self-learning | Not part of the Ossie draft; agents stay proposers ([SL0](../SL0-semantic-layer-architecture.md) D7) |
| A triple store, SPARQL, OWL reasoning | PostgreSQL is the only database. W3C formats come from the existing Ossie converters |
| `AGG()` in SQL connections | BI tools need their own measure objects anyway. Later, if somebody asks |
| Dashboards, saved charts | Classifyre is not a BI tool |
| Many-to-many relationships, window functions and cumulative metrics | The draft or its compiler does not support them |

## 3. Approaches and decisions

### Where metrics live

| Option | For | Against |
| --- | --- | --- |
| **A tab on the Data Product (chosen)** | Owner, versions, access, masks and certification exist already; nothing new in the menu | No metric across products |
| A page "Metrics" of its own | One list of all metrics | A new object with its own owner, rights and versions; a new menu entry |
| In the glossary, on a term | Definition and calculation side by side | A term has no tables, no access and no versions |

### Where the ontology lives

| Option | For | Against |
| --- | --- | --- |
| **Inside the glossary (chosen)** | A business object is a term with properties: same approval, same review queue, same map | The glossary gets one more idea to explain |
| A separate modelling page | Room for a full modelling tool | Two places that both say what "Customer" means |

### How metrics are calculated

| Option | For | Against |
| --- | --- | --- |
| **Upstream's `ost` compiler, copied in at a fixed commit (recommended)** | About 2,900 lines we do not write; tested by upstream's compliance suite; its SQL passed our gate unchanged | A draft, written for tests; we have to follow it |
| Our own compiler | Full control | The research estimates 8–12 person-weeks, and we would own every edge case |
| One fixed SQL per metric, no compiler | Simple | No grouping by any column, wrong totals as soon as two fact tables meet |

### All decisions

| # | Decision | State |
| --- | --- | --- |
| O1 | Metrics live on the Data Product, calculated from its output ports only | **Decided** by the product owner, 2026-12-27 |
| O2 | Business objects live in the glossary; the map gets a third view, "Model" | **Decided**, 2026-12-27 |
| O3 | Everything is built as one programme, in phases of one commit each | **Decided**, 2026-12-27 |
| O4 | Copy `ost` and the Ossie Python models into the CLI at a fixed commit | Recommended |
| O5 | A changed calculation is a **major** version, because the same name gives another number | Recommended |
| O6 | A metric that masks would falsify is refused with a reason, never calculated | Recommended, rule R2 |
| O7 | Words in the interface: Metric, Business object, Value type, Property. Never "ontology" or "semantic model" | Recommended, [05 §7](05-web.md#7-words) |
| O8 | [SL0](../SL0-semantic-layer-architecture.md) D4 ("no properties in v1") is lifted **for properties**. Functions, actions and rules that run stay out | Follows from O2 |

## 4. How it fits together

```text
 Glossary                                   Data Product "Orders"
 ┌───────────────────────────┐              ┌─────────────────────────────────────────┐
 │ Business object: Customer │  "this table │ output ports: order_lines, returns,      │
 │   number  (identifies it) │◄─  holds" ───│               customers                  │
 │   region                  │              │ keys and links between them              │
 │ Term: Net revenue         │◄─ "means" ───│ metrics: net_revenue, return_rate        │
 └────────────┬──────────────┘              └───────┬──────────────────────┬──────────┘
              │                                     │                      │
              │                     ┌───────────────▼──────────────┐       │
              │                     │ query worker                 │       │
              │                     │ 1 check masks  2 compile     │       │
              │                     │ 3 gate         4 DuckDB      │       │
              │                     └───────────────┬──────────────┘       │
              │                                     │                      │
              ▼                                     ▼                      ▼
      ontology + mapping file         web, REST, AI agents (MCP)    semantic model file
```

| Ossie | Classifyre | Kept in |
| --- | --- | --- |
| semantic model | one version of a Data Product | `DataProduct.semantics`, `DataProductVersion` |
| dataset | a published output port, `products.<slug>.<port>` | `DataProductOutputPort` |
| field | a column of the port | `DataProductOutputPort.columns` |
| relationship | a link between two ports | `semantics.links` |
| metric | a metric | `semantics.metrics` |
| concept, EntityType | a business object | `GlossaryTerm` with `modelKind = OBJECT` |
| concept, ValueType | a value type | `GlossaryTerm` with `modelKind = VALUE` |
| relationship of a concept | a property | new table `GlossaryProperty` |
| mapping | "this table holds Customer" | `semantics.tables[].holds` |

An Ossie EntityType is a *kind* of thing (Customer). A Classifyre **entity** is one real thing (ACME GmbH). They must never be mixed up: entities are not exported.

## 5. What we checked, and where the research is corrected

The research is right about the direction. These points changed after reading the upstream repositories and running them.

| # | The research says | What we found |
| --- | --- | --- |
| C1 | There is no reference compiler; writing one takes 8–12 person-weeks | `apache/ossie/ost` has one (`lowering.py`, `expander.py`). It is meant as a test runner and is not on PyPI, so we copy it |
| C2 | The example points at the raw ERP tables | Readers of a Data Product cannot read those, and the names would leak. Datasets are output ports |
| C3 | Two of its three example files are used as they are | They fail the official validator: `desired_direction: increase` is not allowed, and the ontology has no `version`. Corrected in [examples/](examples/) |
| C4 | A mask called `deterministic_hash` | Our masks are `redact`, `partial`, `hash`, `null`, `scrub` |
| C5 | Masks simply apply to metrics | A masked key gives a **wrong number without an error**. See below, and rule R2 |
| C6 | – | Upstream also has a REST API for models (`rest/openapi.yaml`, beta) and a compliance suite. We use both |

**What we ran** (throwaway code, in memory, 4 threads, 2 GB):

- Upstream's compiler → our unchanged `gate.py` → DuckDB: metrics on one table, on two fact tables at once and across tables all passed the gate.
- One million rows: 0.1–0.75 s. A plain hand-written query took 0.11 s where the compiled one took 0.51 s. Grouping into 100,000 groups was no problem.
- **Masked keys falsify totals.** The true total was 970,000:

  | Key column is | Total shown |
  | --- | --- |
  | clear | 970,000 |
  | `hash` | 970,000 |
  | `partial` (last four) | 533,500 |
  | `redact` | 170 |
  | `null` | 0 |

  Joining on two redacted columns counted rows many times over: 194,000 instead of 9,700.
- **Even `hash` has a trap.** Our hash ignores upper and lower case and outer spaces, so the keys `A1` and `a1` become one.
- Ossie's JSON query refuses filters on two tables, for example region of the customer *and* date of the order. Filtering inside the tables a metric starts from gave the same numbers as hand-written SQL, also with two fact tables ([02 §4](02-metric-queries.md#4-what-we-add-to-the-ossie-query)).
- The official JSON Schemas load in our validator (Ajv), once the core and ontology schemas are registered under the addresses the others refer to.

**Not tested:** real remote sources, ports built by workflows, very wide tables, and more than two fact tables in one query. Phase 1 tests them.

## 6. Rules

| # | Rule |
| --- | --- |
| R1 | A metric reads **published output ports of its own product**, never the tables behind them. |
| R2 | **Right or refused.** If the reader's masks could change a number, there is no number but a sentence that says why. The worker decides this; an unknown case is refused. |
| R3 | Compiled SQL is treated like SQL a stranger typed: it goes through the same gate, masks, row filters, limits and log. The compiler is never trusted with access. |
| R4 | Where a row filter applies, the number is marked "for the rows you may read". |
| R5 | A calculation that uses a column the reader may not see is not shown to them, and neither is the column's name. |
| R6 | Published metrics change only with a version of the product. |
| R7 | An AI agent proposes. A person publishes metrics and approves business objects. Agents never change what a person approved (SL-8). |
| R8 | An import always becomes a draft. It never grants access, loosens a mask or skips an owner's consent. |
| R9 | An export contains only what is published or approved, and only what the exporting person may see. What was left out is counted, not named. |
| R10 | Stored data is ours; Ossie is a format at the edge. When the draft changes, the serializer changes, not the database. |

## 7. Phases: one commit each

Each commit leaves `develop` working: migrations applied, tests and type checks green, both languages complete, the change tried on the dev stack. No branches and no feature flag; the web shows metrics from phase 3 on.

| # | Commit | What is in it | Needs | Size |
| --- | --- | --- | --- | --- |
| 1 | `feat(query): calculate Ossie metrics with masks checked first` | Copied compiler, mask check, metric request in the query worker, compliance tests. No API route yet | – | M |
| 2 | `feat(data-products): metrics, keys and links on a Data Product` | Migration, draft and publish, check, versions, query endpoint, Ossie schema for models | 1 | L |
| 3 | `feat(web): Metrics tab on Data Products` | Tab, metric editor, tables and keys, Try it, IA files | 2 | L |
| 4 | `feat(ai): agents list, query and propose metrics` | Three MCP tools, chat on the tab, agent template | 3 | M |
| 5 | `feat(glossary): business objects with properties` | Migration, API, review queue, "this table holds" | 2 | M |
| 6 | `feat(web): model view and properties in the glossary` | Third map view, Properties tab, table → object picker, IA files | 5 | L |
| 7 | `feat(standards): export metrics and business objects as Ossie` | Three files in the product ZIP and the glossary export, `0.1.1` for older tools | 5 | M |
| 8 | `feat(standards): import Ossie files as drafts` | Dry run, report, both import dialogs | 6, 7 | M |
| 9 | `feat(api): read-only Ossie API, two agent tools for business objects, guides` | Upstream's REST shape, MCP tools, user documentation | 7 | M |

If phase 1 fails its tests with real sources, stop there: nothing visible has been built. The rest does not depend on `ost` in particular, only on something that turns a metric request into SQL.

### Done means, per phase

1. **Compiler.** Upstream's `compliance/wide_table` cases run in CI; each passes or stands in a list with a reason. Tests for every row of the [mask table](02-metric-queries.md#3-the-mask-check). A metric on a PostgreSQL port and on an S3 Parquet port gives the same number as hand-written SQL.
2. **Product.** A metric can be drafted, checked, published, read by a reader and restored with an old version. A changed calculation becomes a major version. A reader with a masked amount gets a reason.
3. **Web.** The four states of a metric are visible; keyboard and phone work; `ia-map.spec.ts` and `vocabulary.spec.ts` pass.
4. **AI.** An agent asked "net revenue by region" calls `query_metrics` and does not write SQL. A proposal is a draft that a person sees.
5. **Business objects.** An object cannot be approved without an identifying property. A proposal lands in the review queue.
6. **Glossary web.** The model view draws 200 objects smoothly and is readable as a list.
7. **Export.** Every exported file passes the official validator in CI. No restricted column name appears in any file.
8. **Import.** The three example files import, export again and are equal in content. A file with 0.1.1 gets a clear message.
9. **API.** A client built from upstream's `openapi.yaml` can list and read models.

Every phase that people notice carries a note in `changelog.d/`, and the PRD index and status table in [docs/prd/README.md](../README.md).

## 8. Risks

| Risk | What we do |
| --- | --- |
| Ossie is a draft; `0.3.0.dev0` is a fixed value in its schemas and will change | R10. Schemas and compiler are fixed to one commit; a script updates both, and the compliance tests show what changed |
| `ost` is written for tests, not for production | It only produces SQL, which the gate checks (R3). Wrong numbers are caught by comparing with hand-written SQL in tests |
| Owners declare a key that is not unique | The check counts before publishing; a quality rule for the key is offered |
| People compare two numbers that differ by row filter | R4, on the web, in the API and in what agents are told |
| Small groups reveal individuals ("average salary in a team of one") | Not new: whoever may read the column can already do that in SQL. A metric over a masked column is refused. A minimum group size can come later |
| "Metric", "dimension" and "model" already mean something elsewhere | [05 §7](05-web.md#7-words) |

## 9. Open questions

None block phase 1.

1. ~~Should certification ask for a description on every metric?~~ Decided: no line in the checklist. A metric without a description cannot be published (`description_missing`), so the line could never be open.
2. Which other tool do we show first in the documentation: dbt, Snowflake or Databricks? Recommended: dbt, because its converter runs without an account.
3. Do we say "Apache Ossie" on the website? Recommended: only after phase 7, and as "exports Apache Ossie files (draft standard)".

## 10. As built

What differs from the design above, per phase, and why.

### Phase 1: the compiler (2026-12-27)

`apps/cli/src/query/semantic/`: `_ossie/` is copied by `scripts/update-ossie.sh <commit>` and never edited; `model.py` reads the request, `guard.py` is the mask check, `compile.py` asks the compiler and wraps its answer.

| Decision | Why |
| --- | --- |
| A link carries `hashSafe`, as a key does. Hashed **text** links need both | The hash trims and lower-cases first, so `"a1 "` and `"A1"` meet when hashed and not when clear |
| Floats, and types nobody knows, count as text in the mask check | 0.0 and -0.0 are equal and hash differently |
| A request can say which columns **arrive** masked (`arrivesMasked` on a table) | A port's inputs may be masked for its owning group; the API then leaves the port's own mask out so that nothing is hashed twice, and the check would have taken the column for clear |
| `uses.as` also knows `distinct` | Counting different values and counting values survive different masks |
| Filters also compare: `gt`, `gte`, `lt`, `lte`, `is_null`, `is_not_null` | "In 2026" is a range |
| Names in the answer are made unique in the worker, not in the API | The worker knows which table a name came from |
| Without `orderBy` the answer is ordered by its groups | The same question gives the same rows in the same order |
| More error codes: `metric_invalid`, `metric_invalid_value`, `metric_column_missing`, `metric_no_date`, `metric_no_key`, `metric_link_not_key`, `metric_filter_masked`, `metric_group_masked`, `metric_link_masked`, `metric_no_access`, `metric_formula` (for the owner), `metric_broken` (for a reader) | One reason each, so that the page can say what to do |

The lab for trying each phase on the dev stack is `development/metrics-lab/`.

### Phase 2: metrics on a Data Product (2026-12-27)

`apps/api/src/data-products/product-semantics.ts` (pure), `product-semantics.service.ts` (draft, check, publish, questions), `product-semantics-sql.ts` (the queries of a check), `QueryRunService.runMetrics()`.

| Decision | Why |
| --- | --- |
| `POST /semantics/check` answers with the draft, whose `check` runs in the background; the page reads the draft until it is done | A check is several queries, not one run. It is stored with the draft, so it survives a reload and a second owner sees it |
| Publishing needs a passed check of exactly this draft, over the port revisions of now (409 `METRICS_NOT_CHECKED`) | Otherwise an unchecked key could be published |
| `uses`, `sql`, `keyChecked` and `hashSafe` are only ever written by the check; a saved draft that contains them loses them | They decide who gets a number. Nobody may write them by hand, an agent least of all |
| The values of a check are shown only to the person who ran it | Another steward may see the same amount masked |
| `DELETE /semantics/draft` | "Start again from what readers have" |
| A release of ports that would break metrics is refused (409 `METRICS_WOULD_BREAK`, with their names) or removes them with `metrics: "drop_broken"`. Correcting them is a release of its own, before | Ports and metrics each have their own draft and check. One release for both would have to check metrics over ports that do not exist yet |
| Bringing back a version brings back its metrics; one from before there were metrics has none | "The metrics as they were" |
| Links are also suggested where a column has the name and type of another table's key; joins in the ports' SQL are not read | Finds more than parsing SQL, and the check decides anyway |
| Every column that comes only from masked ones counts as arriving masked, unless it is an aggregate | A transformed `NULL` is still no amount |
| A long `X-Query-Run-Meta` is compressed (`z:`) | The SQL of 20 metrics is 27 KB in base64; servers take about 16 KB of headers |
| Who can use a metric is decided twice, in TypeScript and Python. `apps/cli/tests/fixtures/metric_masks.json` holds both to the same 280 answers | The page must not start a job per metric |

### Phase 3: the Metrics tab (2026-12-27)

`apps/web/components/data-products/metrics/`, `apps/web/lib/product-metrics.ts` (pure), `apps/web/lib/metric-links.ts`. In the API: `check.groups` (who will get no number), `metricCount`, `unpublishedMetrics` and `metricChanges` of a version, and the list of Data Products is also searched by metric names.

| Decision | Why |
| --- | --- |
| Metrics have a bar and a dialog of their own for publishing, beside the one for output ports | They are a release of their own since phase 2. One bar for both would have to explain which of the two is held back, and why |
| A changed calculation is served beside the main version unless the publisher chooses otherwise | As for output ports: nobody's number changes overnight |
| "Tables and keys" is a small canvas with the shared table box and suggested lines, not the whole canvas of the query page | That one has a catalog, a result and a chat, none of which exist here. Phones get the forms alone |
| A link always leads to the key of the other table; its column pairs follow when the key changes | Any other link would be refused by the check |
| "Percent" formats a share (0.124 is 12.4 %), "duration" a number of seconds | Both are what a division or a difference of times gives |
| Metrics with different units are never drawn on one chart; the table is shown | Two scales on one chart mislead |
| The editor offers only number columns for a sum or an average | The check would refuse the others |
| There is no notice "Data query is switched off" | There is no such switch for a workspace |
| "Ask AI" on the tab comes with phase 4, "Import" with phase 8, "This table holds" with phase 6 | Nothing is shown that does not work yet |
| All seven languages at once | They went live after this PRD was written |

`development/metrics-lab/ui_check.py` walks through the tab as the people of the lab.

### Phase 4: agents and the chat (2026-12-27)

MCP tools `list_metrics`, `query_metrics` and `propose_metrics` (`apps/api/src/data-products/metrics-mcp-tools.ts`), the chat surface `data-product-metrics` (`apps/api/src/assistant/surfaces.ts`, `apps/web/components/data-products/metrics/use-metrics-assistant.ts`), one way to put a proposal into the draft for both (`metrics-proposal.ts`, `POST data-products/:id/semantics/proposal`) and the agent template "Metric suggester".

| Decision | Why |
| --- | --- |
| A proposal names tables and columns, never ids | That is how agents and people talk about them. One function in the API translates, for MCP and the chat |
| Every proposal is worked out before it is kept or shown | A metric that cannot be calculated helps nobody. An agent gets the reasons back and nothing is saved; the chat lets the model correct itself up to the usual limit, and then drops the proposal and says why |
| Only problems the proposal causes count against it | A draft may already have other gaps; they are the owner's |
| Problems that only come from the rights of the person asking (masked column, row rule) do not stop a proposal | Somebody who sees more has to check it; publishing needs that check anyway |
| An agent never changes something published; a person in the chat may | R7. An agent may correct a metric that exists only in the draft |
| `query_metrics` stands beside `query_data`: opening the workspace is enough to call it, and access is decided per table | The same rule as in the REST API. The gate decides, not the list of tools |
| Notes such as "only your rows" come with a sentence that tells the agent to pass them on | Without it the number travels on without its limits |
| A tool group of its own for metrics | The template can propose metrics and nothing else, above all no new Data Products |
| In a drawer the chat opens inside the drawer | An open drawer blocks everything outside |
| Applying in the chat first saves what a form holds, where the next save would overwrite the chat | Nobody loses what they typed. It stays in the draft |
| The endpoints of phases 2 and 3 now validate what they are sent | Broken requests ended in a 500 instead of a 400, and discarding a draft always did: the version arrived as text |

`development/metrics-lab/agent_check.py` calls the tools over `/mcp` as five people. `chat_check.py` walks through the chat in the browser with a scripted stand-in for the model. `agent_ask.py` puts a plain question to a real agent; it needs `claude` to be signed in and has not been run yet.

### Phase 5: business objects with properties (2026-12-27)

`apps/api/src/glossary/glossary-model.*` (`glossary-model.ts` holds the rules without a database), table `glossary_properties`, `apps/api/src/data-products/product-objects.ts` ("this table holds"), `GET data-products/held-objects`.

| Decision | Why |
| --- | --- |
| A proposed property is a row with status draft, as proposed relations are; there is no new kind of suggestion | The review queue reads it where it is. One copy, one migration |
| The kind, the plain type and the first properties are part of saving a term (`POST glossary`) | There is no `PATCH` for a term, and an approved object and its identity have to be saved in one step |
| Approving a proposed object approves the properties that identify it; the others stay in the queue | An object cannot be approved without them |
| Accepting a proposed identity on a word makes the word a business object | That is what was proposed. For any other property the identity comes first |
| A new object without an identity is saved as a draft; asking for "approved" is refused | People may stop halfway, but nothing half is agreed |
| The sentence is stored as `{object} belongs to {value}` | It stays right when either is renamed. Exports write the names |
| An object cannot become a word again or be deleted while it has properties, or a table or a property holds it. Products that are not published are only counted | B6, and nobody learns the name of a draft from an error |
| "Identifies" always means "required" | A key cannot be empty |
| What a table holds is checked against the glossary when checking and again when publishing; it never blocks working out the numbers | The glossary can change between the two, and no number depends on it |
| Suggested only when everything that identifies the object is there and is the key of the table | An order line has a customer number and is no customer |
| Visitors of a public workspace may read which tables hold what | The published metrics of each product already tell them. Hidden columns are never named |
| The screens for all of this come with phase 6; here only the review queue shows the new proposals | Phase 6 is where the PRD draws them |

`development/metrics-lab/objects_check.py` tries it on the dev stack.

### Phase 6: model view and properties in the glossary (2026-12-27)

`apps/web/components/glossary/model/` (view, drawing, list, dialog, tab), `lib/glossary-model.ts` (what is drawn, without a browser), `components/data-products/metrics/holds-field.tsx` ("This table holds").

| Decision | Why |
| --- | --- |
| The model view opens on all schemes, and asks for one only when more than 200 objects would be drawn | Most glossaries have a few dozen objects, often in no scheme. A first scheme picked for them would hide the rest |
| The boxes are the table boxes of the other canvases; a property is a row with its label | One look for everything that is drawn. The name in files is on the term page |
| Lines run only between objects in view | What a property holds is in its row in any case |
| The list says each property as its sentence, "Customer belongs to Sales region" | It is read aloud as it was meant, and it is the default on phones |
| Drawing or list is kept in the address (`as`) | A link opens what its sender saw |
| "What tells one from another?" is asked when an object is made, not when it is edited | It has its properties by then, and they have a tab |
| A property opens in a dialog, also when a line was drawn or an own verb becomes a property | One form for all four ways in |
| Value types say on their Overview which properties hold them | They have no properties, so they have no tab |
| Approving and declining a proposed property is possible on the tab, beside the review queue | Whoever looks at the object can answer there |
| The empty view offers *Add business object*; *Import* follows with phase 8 | Nothing is shown that does not work yet |

`development/metrics-lab/model_check.py` walks through it in a browser: drawing, new object, tab, keyboard only, phone, dark, German.

### Phase 7: metrics and business objects as Ossie files (2026-12-27)

`apps/api/src/standards/ossie.ts` (the format), `data-products/product-ossie.ts` and `glossary/glossary-ossie.ts` (what goes in), `data-products/product-export.service.ts` (files, ODPS and ZIP for one reader), `components/data-products/standard-files-dialog.tsx`, `components/glossary/ossie-export-dialog.tsx`.

| Decision | Why |
| --- | --- |
| Hidden columns also leave the ODCS contracts, their quality rules, the sample queries and the SQL of a port, in ODPS and ZIP | R5 is worth nothing if the next file in the same ZIP names the column. Whoever may edit the product still gets everything |
| A table without a column the reader sees is left out, and counted | Its name alone says nothing useful, and an empty dataset is not valid |
| The product's ontology has only what its tables hold; the glossary's has everything approved | A file for one product should not carry the whole glossary. It is named after the scheme when all are in one, otherwise after the product |
| No Ossie file without metrics, keys, links or business objects | The dialog then has no tabs, as before |
| The ODPS file points at the model with the custom property `classifyre.semanticModel` | ODPS wants an absolute address in `authoritativeDefinitions`, and a path in a ZIP is none |
| Unit, format, the version of the product and the like are `nonportable_extensions` of `CLASSIFYRE` | Ossie has no field for them, and other tools may ignore them |
| 0.1.1 is offered beside 0.3 | dbt and Snowflake read only that. `AGG` is written out there, and business objects are not in it |
| A name that is also an SQL word is written `"DATE"` in expressions | Upstream's validator reads a declared `date` that way. In 0.1.1 it stays `"date"`, as the column is called |
| An object with several identifying columns is not mapped from a table that only refers to it | One column does not say which one it is |
| CI runs upstream's validator, at the commit the compiler is copied from, over what the exporter writes for an owner, for readers and for odd names | A JSON Schema does not notice a link to a table that is not there |

`development/metrics-lab/ossie_check.py` hides a column on the running stack, compares owner and reader, and runs the validator over every file.

### Phase 8: Ossie files in, as drafts (2026-12-27)

`apps/api/src/standards/ossie-read.ts` (reads and limits a file), `data-products/product-ossie-import.ts` and `glossary/glossary-ossie-import.ts` (what a file means here, without a database), `POST data-products/:id/semantics/import`, format `ossie` of `POST glossary/import`, `components/files/file-import-dialog.tsx` (one dialog for both).

| Decision | Why |
| --- | --- |
| The glossary's import and the metrics' import share one dialog and one report | Same two steps, same words. Later imports get them for nothing |
| Choosing files for metrics checks them at once; the glossary, where text can also be pasted, waits for *Check* | Nothing is written either way |
| *Keep* also fills in what is missing, such as a key or a link | Keeping means that nothing of yours is changed, not that the file is ignored |
| `SUM(x)`, `COUNT(*)` and the like, with or without a filter, become a simple calculation again; everything else stays a formula | People can go on in the form they know |
| A formula of another dialect enters the draft without SQL, its text beside it, and blocks publishing until somebody writes it | Nothing is translated silently, and nothing is lost |
| Extensions of other vendors are kept, and exported again only to who sees every column | They may name a column we cannot recognise in them |
| Our own 0.1.1 file is read; to be readable its metrics now say which table they belong to. Any other 0.1.1 file gets the message with upstream's migration note | 0.1.1 has no place for it, so it is our extension |
| Descriptions of tables are not taken over, and the report says so | They belong to the output port, which has a form and a version of its own |
| Business objects are always drafts, also when the importer may approve | R7 and R8. Properties go through the review queue |
| A term that is a word or another kind here is never turned into what the file says; it is reported | Data Products may hold it already |
| The name a concept has in its file is kept beside the term | Exported again it is the same file, also for `IATA` or `SAPPartner` |
| Rules (`requires`, `derived_by`, relationships with several roles) are shown on the Properties tab, exported from the glossary again, and never run | B7 |
| Reasons in the report of the glossary are still English, as before; those of the metrics import are translated | They come from the API as sentences. Codes for them are a change of their own |

`development/metrics-lab/import_check.py` imports, approves and exports the example files on the running stack, sends hostile files, and checks that a forbidden function comes no further than the check. `model_check.py import import-glossary` walks through both dialogs.

### Phase 9: read-only Ossie API, two agent tools, guides (2026-12-27)

`apps/api/src/data-products/ossie-api.*`, `standards/ossie-check.ts` (what `validate` answers), `semantic/business-objects-mcp.ts`, guides `apps/documentation/docs/data-products/metrics.mdx`, `ossie.mdx` and *Business objects* in `how-it-works/glossary.mdx`.

| Decision | Why |
| --- | --- |
| A model is the document of the export, with the same rights; the list adds `left_out`, a field of our own | One builder, one rule about what may be named (R9). Upstream allows further fields |
| `Ossie-Entity-Version` is the version of the product and a hash of what is served | A mask or an approved term changes the model without a new version. With the version alone somebody would keep an old copy |
| Who sees none of a product's metrics gets 404 for it, not an empty model | It would only tell that there is something |
| Reads are recorded as `ossie.read` and `ossie.list`. An answer of 304 or to `HEAD` hands nothing out and is not | The log says who took what along |
| `config` asks for a token too, although upstream allows it without | Every address below a workspace does |
| `validate` checks the schema, names used twice, and keys and links that lead nowhere; it warns that SQL was not read | SQL is checked where it is run: in the draft of a Data Product |
| A body of another kind than JSON answers 415 without `problem+json` | The web server refuses it before our code sees it. The status is right |
| `get_business_objects` needs `glossary.view`, so a pure data consumer does not get it | As in the PRD. They see which table holds what on the Metrics tab |
| No tool of an agent approves a business object any more: not `decide_glossary_proposal`, not `upsert_glossary_term` | R7. Both write as an operator for ordinary words, which would have been a way around the review |
| The guide installs `ossie-dbt` from its repository | It is not on PyPI (checked 2026-12-27). dbt 1.12's own `osi_document.json` is 0.1.1 and is not read |

`development/metrics-lab/rest_check.py` generates a client from upstream's `rest/openapi.yaml` and reads models with it as each kind of reader; `agent_check.py objects` does the same for the two tools. Not tried with a real model: whether an agent asked for "net revenue by region" picks `query_metrics` by itself (`agent_ask.py` needs a signed-in `claude`).
