# 03 · Business objects in the glossary

Part of [PRD OSI](README.md). Phases 5, 6 and 9. Extends [SL1](../SL1-glossary-model.md), [SL4](../SL4-suggestions-and-review.md) and [SL5](../SL5-semantic-canvas.md), and lifts decision D4 of [SL0](../SL0-semantic-layer-architecture.md) for properties.

## 1. What changes for a term

Today a concept such as **Customer** has a definition, labels and relations to other terms. It can now also be:

| Kind | Means | Example | Ossie |
| --- | --- | --- | --- |
| *(nothing, the default)* | A word with a meaning | Churn | not exported |
| **Business object** | A kind of thing that has properties and can be identified | Customer, Order line | `EntityType` |
| **Value type** | What a property holds, with a meaning of its own | Customer number, Region | `ValueType` |

Only concepts can be one. An entity (ACME GmbH) is one real thing and stays as it is; its kind is a concept through `INSTANCE_OF`, as today.

Nobody has to do this. A glossary without business objects works as before, and no empty section appears on ordinary terms.

## 2. Properties

A property belongs to one business object and holds a value or points at another object.

| Field | Customer · region | Order line · ordered by |
| --- | --- | --- |
| Name | `region` | `ordered_by` |
| Holds | value type Region | business object Customer |
| Reads as | Customer *belongs to* Region | Order line *is ordered by* Customer |
| How many | one | one |
| Identifies it | no | no |
| Needed | yes | yes |

- **Holds** is a term *or* a plain type: text, whole number, number, decimal, yes/no, date, date and time. "Name: text" needs no term of its own.
- **Reads as** becomes `verbalizes`, which Ossie requires. If empty, we write "Customer has Region".
- **How many**, seen from the object: one (`ManyToOne`), one and unique (`OneToOne`), or several (no multiplicity in Ossie).
- **Identifies it** marks what makes one customer that customer; several properties can do so together.
- A narrower object inherits the properties of its broader one (`BROADER` → `extends`). They are shown as inherited and cannot be removed there.

**Relations or properties?** Relations stay for words (broader, related, part of, own verbs). A property is about data: something a table can hold. An existing own verb between two business objects, "is ordered by", gets the action *Make it a property*.

## 3. Stored as

Migration `<timestamp>_glossary_properties`; the enum values come in a migration of their own before it.

`glossary_terms` gets `model_kind` (`OBJECT` | `VALUE`, null) and `value_base` (built-in type, only for `VALUE`).

New table `glossary_properties`:

| Column | |
| --- | --- |
| `id`, `object_term_id` | the business object, cascade on delete |
| `name`, `label`, `description` | `name` is unique per object, ignoring case |
| `value_term_id` · `base_type` | exactly one of them, by a check constraint |
| `reading` | "{Customer} belongs to {Region}" |
| `multiplicity` | `ONE` · `ONE_UNIQUE` · `MANY` |
| `identifies`, `required` | |
| `status`, `origin`, `approved_by`, `approved_at` | as for `glossary_relations` |
| `source_iri`, `extras jsonb` | parts of an imported file we keep but do not use |

**Why not `glossary_relations`?** A relation needs a term at both ends, so every "name: text" would need one. It would also be read by search, the map and the suggester, which expect words.

`SemanticSuggestionKind` gets `PROPERTY`.

## 4. Rules

| # | Rule |
| --- | --- |
| B1 | A business object needs at least one identifying property, own or inherited, before it is approved. |
| B2 | A value type has a built-in type, its own or that of its broader value type. |
| B3 | Objects are only narrower than objects, value types only narrower than value types. |
| B4 | An identifying property holds one value, not several. |
| B5 | Business objects have the same approval as terms: draft → approved → deprecated, with `glossary.approve`. Agents propose, and never change what a person approved. |
| B6 | Turning an object back into a word is refused while a product says it holds that object. The message lists the products. |
| B7 | Rules from imported files (`requires`, `derived_by`) are kept in `extras`, shown and exported again, never run. A regular expression never becomes one (SL-7). |

`validateRelationKinds` in `glossary-relations.service.ts` learns B3; `glossary.service.ts` checks B1 on approval.

## 5. "This table holds customers"

The bridge between a word and data. It is set on the Data Product, per output port, and belongs to its version ([01 §4](01-metrics-on-data-products.md#4-stored-as), `holds`).

- The owner picks the business object, and for each property a column, or "not in this table".
- **Suggested** from what is known: a column given the term *Customer number* (`AssetColumnAnnotation.termId`) fits the property that holds *Customer number*, followed by equal names. The owner confirms.
- The identifying properties need a column. Others may be missing.
- `order_lines.customer_id` points at another object, so the link between the tables ([01 §3](01-metrics-on-data-products.md#3-keys-and-links)) and the property *ordered by* are suggested together.

What it gives:

| Where | What |
| --- | --- |
| Term page | "Held by: Orders › customers" |
| AI agents | the way from "customers in Berlin" to a table, a column and a metric |
| Metrics tab | labels and descriptions of columns, from the glossary |
| Export | the Ossie mapping file |

Only output ports, not every table in the catalog. Column terms and bindings already cover those.

## 6. API and agents

| Route | Does |
| --- | --- |
| `PATCH /glossary/terms/:key` | takes `modelKind` and `valueBase` |
| `GET` · `POST /glossary/terms/:key/properties`, `PATCH` · `DELETE …/:id` | properties, with inherited ones marked |
| `GET /glossary/model?scheme=` | objects, value types and properties for the model view |
| existing suggestion routes | accept or dismiss a proposed property |

Two agent tools in the group `glossary`, in phase 9:

| Tool | Right | Does |
| --- | --- | --- |
| `get_business_objects` | `glossary.view` | Objects with properties, how they read, and which tables hold them, as far as the caller sees those products |
| `propose_business_object` | `glossary.edit` | Object and properties as proposals in the review queue |

Changes are written to `GlossaryActivity`, like every other change to a term.

## 7. Tests

- Pure rules (B1–B4, inheritance, no circle) as unit tests in `glossary/glossary-model.spec.ts`.
- Suggestion from column terms: right column, no column, two candidates.
- An integration test: propose, approve, hold, rename the term, export. The key keeps resolving.
