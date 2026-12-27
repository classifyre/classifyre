# 05 · Web

Part of [PRD OSI](README.md). Phases 3, 6 and 8. Follows [apps/web/ia](../../../apps/web/ia/README.md); its files are changed in the same commits (§8).

## 1. In short

- **No new page and no new menu entry.** Three places grow: the Data Product, the glossary map, the term page.
- A reader comes for a number, an owner to define it. The Metrics tab puts the number first.
- People never meet the words Ossie, ontology or semantic model, except as a file format in an export or import dialog.

| Object | Where it lives | Addressed as |
| --- | --- | --- |
| Metric | Data Product → tab **Metrics** | `/data-products/[id]?tab=metrics&metric=net_revenue` |
| Business object, value type | Glossary → concept | `/glossary/terms/[key]?tab=properties` |
| All business objects together | Glossary → tab Map → view **Model** | `/glossary?tab=map&layout=model` |

## 2. Data Product: tab Metrics

Order of tabs: Overview · Output ports · **Metrics** · Access · Activity · Versions. Six, within the two to seven of `patterns.md`; it stands after the ports because it belongs only to this object and builds on them.

```text
‹ Data Products
ORDERS                                   (bell)  [Export ▾]  [Edit]  [Request access]
Active · Certified · v1.2.0 · Healthy

 Overview   Output ports (3)   Metrics (4)   Access   Activity   Versions (5)
─────────────────────────────────────────────────────────────────────────────────────
┌ [ Search metrics         ]  [ Table ▾ ]  [ Ready for me ]        [⋯]  [ Add metric ] ┐
└──────────────────────────────────────────────────────────────────────────────────────┘
  METRIC             MEANING                          TABLE         UNIT   FOR YOU
  Net revenue        Net amount before returns        Order lines   EUR    ● Ready
  Returned amount    Net amount sent back             Returns       EUR    ◐ Ready, your rows
  Return rate        Returned share of net revenue    2 tables      %      ◐ Ready, your rows
  Average basket     Net revenue per order            Order lines   EUR    ○ Not with your access

 TRY IT                                                                      SECTION
┌──────────────────────────────────────────────────────────────────────────────────────┐
│ Show      [ Net revenue × ] [ Return rate × ] [ + ]                                    │
│ Group by  [ Region × ] [ Order date · by month ▾ × ] [ + ]                             │
│ Only      [ Order date  from 2026-01-01 × ] [ + ]                        [ Calculate ] │
├──────────────────────────────────────────────────────────────────────────────────────┤
│ ⓘ For the rows you may read. A row rule applies to Returns.        [ Chart | Table ]   │
│   … chart or table …                                                                  │
│   12 rows · 0.4 s                         [ Open in Query ]  [ Export ]  [ Copy call ] │
└──────────────────────────────────────────────────────────────────────────────────────┘
```

**The list** is built from `data-table-parts.tsx` with a toolbar like `asset-filter-bar.tsx`. Fields in this order everywhere: label · meaning · table · unit · for you. "For you" has a word and a tone, never colour alone.

**A row opens in place**, so the list stays in view: description, calculation (or "uses a column you may not read"), term, what it can be grouped by, who changed it in which version, and *Try it*, which asks at once. The metric is in the address, so it can be shared.

**Try it** is the second view of the tab, beside the list. The question is in the address.

- Starts with the first ready metric by month, if there is a time column, so nobody faces an empty form. It is calculated only after a click, because it reads data.
- *Group by* and *Only* offer only columns that every chosen metric reaches. The others stay in the list, disabled, with the reason: "Returns has no order date".
- Chart: `echart-box.tsx`. One time column gives lines, one other column bars, no grouping gives the number, everything else the table. At most one chart, no choice of types.
- **Open in Query** opens the compiled SQL on the query page. **Copy call** gives the REST call and the question for an AI agent, as `CopyBlock`.
- Export only with `data.export`.

### For the owner

`Add metric` is the main button of the tab. `⋯` has *Tables and keys*, *Suggest metrics*, *Import*. Only people who may edit see them.

With unpublished work, the bar that today says a version is waiting (above the tabs) also counts metrics:

```text
┌ Not published yet: 2 metrics added, 1 calculation changed.    [ Discard ]  [ Publish version ] ┐
```

**The editor is a page** (`/data-products/[id]/metrics/new` and `…/metrics/[metricId]/edit`) with the steps *Basics*, *Calculation*, *Display* and *Check*, as the other long forms. It was a drawer first; four sections, an SQL editor and Ask AI were too much for one.

```text
 ADD METRIC                                                                    ✕
 Label           [ Net revenue                    ]   Name  net_revenue  (edit)
 Meaning         [ Net amount of all order lines, before returns              ]
 Term            [ Net revenue  ×  ]              takes the definition, if empty

 Calculation     ( Simple )  ( Formula )
   Table         [ Order lines ▾ ]
   [ Sum ▾ ]  of  [ net_amount ▾ ]
   Only where    [ status ▾ ] [ is ▾ ] [ paid ]   [ + ]

 Unit            [ EUR ▾ ]   Format [ Currency ▾ ]   Better when  ( higher ) ( lower ) ( – )

 ┌ CHECK ─────────────────────────────────────────────────────────────────────┐
 │ ✓ Calculated: 1,284,310.55 EUR            ✓ Order lines has a checked key    │
 │ ! Readers with masked amounts get no number: 1 of 4 groups                  │
 └─────────────────────────────────────────────────────────────────────────────┘
                                         [ Cancel ]  [ Check ]  [ Save draft ]
```

The last line of the check matters: the owner learns **before** publishing who will not get a number. It names groups only to people who already see the access list.

*Formula* shows one SQL field with the editor of the query page and the columns of the tables beside it. **Ask AI** stands in the header of the page and proposes, with Apply, as on the canvas.

**Tables and keys** is a drawing, so it uses the shared canvas (`visual-schema-workspace.tsx`): the ports as tables, keys marked, links as lines, suggested links dashed with *Use*. No result columns on the right, because nothing is built; the right side says what a table holds.

```text
┌ TABLES AND KEYS · Orders                          [ Ask AI ]  [ Check ]  [ Save draft ] ┐
│  ┌ Order lines ────────┐            ┌ Customers ─────────┐  │ CUSTOMERS                │
│  │ ⚿ order_line_id     │      ┌─────│ ⚿ customer_id      │  │ Key    [ customer_id ▾ ] │
│  │   customer_id       │──────┘     │   region           │  │        ✓ 48,210 rows, unique
│  │   order_date        │            └────────────────────┘  │ Holds  [ Customer ▾ ]    │
│  │   net_amount        │                  │                 │   Number  customer_id    │
│  └─────────────────────┘            ┌ Returns ┐ ┄ suggested │   Region  region         │
│                                     └─────────┘    [ Use ]  │                          │
└──────────────────────────────────────────────────────────────────────────────────────────┘
```

It opens as its own view inside the tab, `?tab=metrics&view=tables`, with a way back, since a canvas needs the height. *Holds* appears with phase 6.

**Publishing** uses `publish-version-dialog.tsx`. It gains a list of metric changes and the kind of version that follows: "The calculation of Net revenue changed: this is a major version, 2.0.0. Readers stay on 1.2.0 until you switch."

### Elsewhere on the product

| Where | What |
| --- | --- |
| Overview | One card "Metrics": the first four, with a link to the tab. Nothing without metrics |
| Versions | Metric changes stand with port changes |
| Export → Standard files | One more file format |
| Port designer | Publishing a port that breaks metrics names them |
| Storefront (`/data-products`) | Search also finds metric names. No new column |

## 3. Glossary: map view Model

The switch over the map gets a third choice beside Taxonomy and Network. Same page, same schemes filter, same rail on the right.

```text
 Map   Concepts   Entities   Schemes   Unbound vocabulary   Proposals (3)
 [ Taxonomy | Network | Model ]   [ Scheme: Commerce ▾ ]        [ List ]  [ Add business object ]
┌─────────────────────────────────────────────────────────────────────┬──────────────────┐
│  ┌ CUSTOMER ──────────┐      is ordered by      ┌ ORDER LINE ──────┐ │ CUSTOMER         │
│  │ ⚿ number   Number  │◄────────────────────────│ ⚿ number  Number │ │ Approved         │
│  │   region   Region  │                         │   net amount  €  │ │ Held by          │
│  └────────────────────┘                         └──────────────────┘ │  Orders          │
│            ▲ is a                                                    │   › customers    │
│  ┌ KEY ACCOUNT ───────┐    ┄┄ proposed ┄┄  ┌ RETURN ┐  [Review]      │ [ Open term ]    │
│  └────────────────────┘                    └────────┘                │                  │
└─────────────────────────────────────────────────────────────────────┴──────────────────┘
```

- Square boxes, 2 px border, 4 px corners, no shadow, like the tables on the canvas. Value types are not boxes; they stand behind the property.
- Lines carry the reading ("is ordered by"). Proposals are dashed.
- Clicking a box fills the rail. Dragging from a property to a box makes a property that points there; the dialog asks for name and reading. The same is possible from the term page without a mouse.
- **List** shows the same as a table: object · properties · held by · status. For phones it is the default, and for screen readers the way in.
- The view opens on one scheme. Over 200 objects it asks to choose one.
- Taxonomy and Network stay as they are.

**Empty:** "Business objects say what your data is about: a Customer has a number and belongs to a region. Start with a term you already have." Main button *Add business object*, second *Import*.

## 4. Term page: tab Properties

Only for a concept that is a business object. Order: Overview · **Properties** · Evidence · Bindings · Cases and watches · Activity.

```text
CUSTOMER                                                    [ Show on map ]  [ Edit ]
Concept · Business object · Commerce · Approved

 Overview   Properties (4)   Evidence   Bindings   Cases and watches   Activity
──────────────────────────────────────────────────────────────────────────────────
                                                                 [ Add property ]
  PROPERTY       HOLDS                READS AS                   HOW MANY   STATUS
  ⚿ number       Customer number      Customer has number        one        Approved
  region         Region               Customer belongs to Region one        Approved
  name           Text                 Customer has name          one        Draft
  orders         Order line (object)  Customer placed Order line several    Proposed  [Review]

 HELD BY
  Orders › customers        number → customer_id · region → region
```

- *Edit* (`term-editor-dialog.tsx`) gets one choice: **Word · Business object · Value type**, one sentence each. Value type also asks for its plain type.
- The Overview of an ordinary concept shows nothing new.
- `Add property` is a dialog: name, holds, reads as (filled in for you), how many, identifies it, needed.
- In the list of concepts "type" shows Business object or Value type, and the filter bar has it.

**Proposals** gets one more kind, *Property*, in the same list with the same accept and dismiss.

## 5. Import and export

The existing dialogs, one more format each.

| Dialog | Gains |
| --- | --- |
| Product → Export → Standard files (`OdpsExportDialog`) | *Ossie semantic model*, version `0.3` or `0.1.1`, and the sentence that a copy in another tool runs with that tool's rights |
| Glossary → Transfer (`glossary-workspace.tsx`) | *Ossie* for export and import |
| Metrics tab → Import | the dialog of the glossary import, moved to a shared component: file, check, report, apply as draft |

## 6. States

| State | Metrics tab | Model view |
| --- | --- | --- |
| Nothing yet, may edit | "Define a number once, and everybody calculates it the same way." *Suggest metrics*, *Add metric* | §3 |
| Nothing yet, reader | "The owner has not published metrics." | "No business objects in this scheme yet." |
| No output port yet | "Metrics are calculated from output ports. Publish one first." with a link | – |
| Nothing matches | "No metric matches" and *Clear filters* | the same |
| Loading | Skeleton rows; for a calculation the state of the run, as on the query page | Skeleton canvas |
| Failed | `load-failed.tsx` with retry | the same |
| Refused by masks | The sentence of [02 §5](02-metric-queries.md#errors) and the two ways out: *Ask the owner*, *How to publish totals* | – |
| No access | "Request access", the same button as at the top | A product the reader may not see is not listed |
| Data query switched off | not a case any more: data query cannot be switched off | – |

**Phone:** the list keeps metric and for you, the row opens for the rest, *Try it* stacks its three lines, *Tables and keys* becomes a list with forms.

**Demo mode** shows everything and saves nothing, as elsewhere.

## 7. Words

English and German in the same commit; `lib/vocabulary.spec.ts` checks them. Other languages follow with their own work.

| English | German | Means | Not |
| --- | --- | --- | --- |
| Metric | Kennzahl | a calculation a Data Product offers | measure, KPI |
| Calculation | Berechnung | how it is worked out | expression, definition |
| Group by | Gruppieren nach | what a metric is split by | dimension (used in data quality) |
| Key | Schlüssel | the columns that identify one row | primary key, grain |
| Link | Verknüpfung | how two tables belong together | join, relationship |
| Business object | Geschäftsobjekt | a kind of thing with properties | entity (that is one real thing), entity type, class |
| Value type | Wertetyp | what a property holds | datatype, domain |
| Property | Eigenschaft | what is known about a business object | attribute, field |
| Holds | Enthält | which object a table contains | mapping |
| Model *(map view)* | Modell | business objects and their properties | ontology, schema |

- "Entity" stays the word for one real thing. Ossie's `EntityType` is always *Business object* here.
- "Model" also names AI models (AI & Models). It is only used as the name of the map view, never as an object. If that turns out to confuse people, call the view *Objects*.
- "Link" and "Property" occur elsewhere in the interface with their everyday meaning; check with the vocabulary test that nothing contradicts.

## 8. What it means for the information architecture

| File | Change | Phase |
| --- | --- | --- |
| `objects.md` | New entry **Metric** (belongs to a Data Product; fields as in §2; states as in "for you"; actions try, add, edit, export). Data Product: *has* metrics. Term: kinds business object and value type, *has* properties, *held by* output ports | 3, 6 |
| `map.md` | `/data-products/[id]`: tab metrics. `/glossary/terms/[key]`: tab properties. `/glossary`: the views of the map | 3, 6 |
| `patterns.md` | Drawing tables: the canvas may also show finished tables without a result ("Tables and keys") | 3 |
| `vocabulary.md` | §7, as `proposed` until the product owner agrees | 3, 6 |
| `gaps.md` | IA-6 (the glossary stands under Pipeline) matters more now, but stays its own decision. Next free number: IA-35 | 3 |

**Rules it bends:** none. **Decided by the product owner:** both homes (O1, O2). **Still to agree:** the words.

The sidebar stays as it is. If metrics are used a lot, a list over all products could become a second view on `/data-products`. Not now.

## 9. Reuse

| Need | Reuse as it is | Change | New |
| --- | --- | --- | --- |
| Tab on the product | `data-product-detail.tsx` tabs, `Tabs urlParam` | one tab, one overview card | `metrics/metrics-tab.tsx` |
| List of metrics | `data-table-parts.tsx`, `data-table-footer.tsx`, filter bar pattern, `lib/url-filters.ts`, `ToneBadge` | – | `metrics/metrics-table.tsx`, tone map in `lib/status-tone.ts` |
| Editor | form page with steps, SQL editor of the query page, `glossary-terms-picker.tsx` | – | `metrics/metric-editor-page.tsx` |
| Tables and keys | canvas, table nodes, link lines and suggestions, inspector | a mode without result, a key per table, "holds" | `metrics/tables-view.tsx` |
| Try it | run status, result table and export of the query page, `echart-box.tsx`, `CopyBlock` | – | `metrics/metric-explorer.tsx` |
| Publish | `publish-version-dialog.tsx`, `product-versions-tab.tsx` | list of metric changes | – |
| Ask AI | canvas chat, proposal with Apply | – | surface `data-product-metrics` |
| Model view | `meaning-map.tsx`: page, scheme filter, rail, `layout` in the address | third layout, rail for objects | `meaning-map/model-layout.tsx`, box for an object |
| Properties | term page, `relate-dialog.tsx` as a pattern | `lib/glossary-tabs.ts`, `term-editor-dialog.tsx` | `term-properties.tsx`, `property-dialog.tsx` |
| Review | `proposals-panel.tsx` | one kind | – |
| Import | dialog in `glossary-workspace.tsx` | moved out, format added | – |

About two thirds exist. Really new are the metric editor, *Try it* and the drawing of business objects.

## 10. Tests

- Component tests: the states of §6, the four "for you" words, the open row from an address, disabled columns with their reason.
- `ia-map.spec.ts`, `vocabulary.spec.ts`, `route-titles.spec.ts`, `breadcrumbs.spec.ts`.
- One path in the browser on the dev stack: owner adds a metric, checks, publishes; reader calculates it; a reader with a masked amount sees the reason. In light and dark, on a desktop and a phone, in English and German.
- Keyboard only: add a metric, open a row, use the list form of the model view.
