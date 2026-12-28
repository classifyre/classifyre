# 04 · Ossie files in and out

Part of [PRD OSI](README.md). Phases 7, 8 and 9.

## 1. The files

| File | Contains | From |
| --- | --- | --- |
| `<slug>.semantic_model.yaml` | ports, keys, links, metrics | one version of a Data Product |
| `<scheme>.ontology.yaml` | business objects, value types, properties | approved terms |
| `<slug>.mapping.yaml` | which column holds which property | "this table holds" |

Real examples: [semantic model](examples/orders.semantic_model.yaml), [ontology](examples/commerce.ontology.yaml), [mapping](examples/orders.mapping.yaml). All three pass upstream's `validation/validate.py`, and the first one compiles and passes our gate.

## 2. How it is written

As ODCS and ODPS are today (`apps/api/src/standards/`):

- The three official schemas are copied **unchanged**, with their commit in `standards/README.md`: `ossie-core`, `ossie-ontology`, `ossie-mapping`, each `-0.3.0.dev0.schema.json`.
- `standards/ossie.ts`: `ossieModelProblems()`, `ossieOntologyProblems()`, `ossieMappingProblems()`, `serializeOssie()`. YAML through the existing `portableYaml()`.
- They use JSON Schema 2020-12, so Ajv's `dist/2020`, not the `Ajv2019` of `bitol.ts`. The ontology and mapping schemas point at each other's addresses on GitHub: register the core and ontology schemas under those addresses, or compiling fails. Nothing is loaded from the network. Register the format `iri`, or Ajv only warns.
- A schema cannot check meaning (a link to a missing table, a name used twice). CI runs upstream's validator on the exported examples as well.
- Every file is validated before it leaves. An invalid export is a bug and an error, never a file.

## 3. Export

| Where | What |
| --- | --- |
| Product → Export → **Standard files** | The dialog that offers ODPS today also shows the Ossie model |
| Product ZIP (`GET /data-products/:id/bundle`) | adds `semantics/`, `ontology/`, `mappings/`. Without metrics or objects those folders are missing |
| Glossary → **Transfer** | "Ossie" beside CSV and SKOS, for a scheme |
| `GET /data-products/:id/ossie?version=&format=0.3\|0.1` · `GET /glossary/export?format=ossie` | the same, for scripts |

| In Classifyre | In the file |
| --- | --- |
| port | dataset, source `products.slug.port` (a string: the official converters for Snowflake, Databricks and dbt stop at the object form) |
| column type | `datatype`; what does not fit becomes `Opaque` |
| label, description | `display_name`, `description` |
| simple calculation | its SQL |
| unit, format, term | `nonportable_extensions`, vendor `CLASSIFYRE` |
| product guidance | `ai_context.instructions` |
| labels and synonyms of a term | `ai_context` of the concept, where the schema allows it, otherwise `annotations` |
| term key `net-revenue` | concept name `NetRevenue`; two equal names get the scheme in front |
| `sourceIri` of a term | `iri`; without one, none is made up |

**Never in a file:** SQL of a port or names of tables behind it, hidden columns, drafts, terms that are not approved, entities, people's names or addresses, masks and row rules of single people. What was left out is counted in the dialog ("2 metrics and 1 column were left out") without names (R9).

A metric that uses a hidden column is left out for people who may not see it. The owner's export has it.

**`0.1.1` for older tools.** Some tools still read only the older shape, where everything sits in a `semantic_model` list and expressions carry dialects. One function, `toOssie011()`, for the semantic model only. Drop it when nobody needs it. Which tools those are must be checked again in phase 7; the research names Snowflake and dbt 1.12.

**ODPS.** The product's ODPS file refers to the semantic model through a field the ODPS 1.1 schema allows. Our ODPS validator decides which in phase 7.

## 4. Import

Two doors, by what the file is about:

| File | Door | Becomes |
| --- | --- | --- |
| semantic model | Metrics tab → Import | draft of keys, links and metrics of **this** product |
| ontology | Glossary → Transfer → Import → Ossie | draft business objects, value types, properties |
| mapping | Metrics tab, together with the model | suggestions for "this table holds" |

Always in two steps, like today's glossary and ODPS import: **check** (nothing is written) and **apply** (a draft).

The report says for each part: new, changed, equal, or not taken over with the reason.

- **Tables.** A dataset is matched to a port by its address, then by name. What does not match is asked for: pick a port, or leave it out. A dataset never creates a port, adds a source or asks an owner for consent (R8).
- **Formulas** in another dialect are shown as they are and marked *has to be rewritten*. We do not translate them silently.
- **Unknown extensions** of other vendors are kept and exported again.
- **Existing metrics** with the same name: keep, or replace in the draft. Existing terms: the three choices of today's import dialog.
- **Limits:** 5 MB, a depth limit, no YAML aliases or custom tags. References to other files are only looked for in the same upload; nothing is fetched from an address in a file.
- An older version (`0.1.1`, `0.2.0.dev0`) gets a message that names upstream's migration note. A file made by our own `0.1.1` export is read.

## 5. dbt, Snowflake, Databricks and others

We do not build converters. Upstream has about 35, and the guide shows the way for the first one:

```text
dbt project ──ossie-dbt──► Ossie file ──import──► draft in Classifyre
Classifyre ──export──► Ossie file ──converter──► Snowflake, Databricks, OWL, SHACL …
```

For BI tools the direction is one way: Classifyre is where the metric is defined, the tool gets a copy. What is changed there does not come back by itself. A copied metric runs with the rights of that tool's connection. Only through Classifyre (its API, agents or a SQL connection) do the reader's masks apply; the export dialog says so.

## 6. Read-only Ossie API

Upstream describes a catalog API (`rest/openapi.yaml`, beta 0.1.0). We serve the reading half, so that tools can fetch models without a file:

| Route (below the workspace address) | Returns |
| --- | --- |
| `GET /ossie/config` | what is supported |
| `GET /ossie/v1/models` | one model per Data Product with metrics that the caller sees |
| `GET /ossie/v1/models/{slug}` | the main version, with `Ossie-Entity-Version` |
| `POST /ossie/v1/validate` | problems of a sent file; stores nothing |

- Media type `application/vnd.ossie+json; version="0.3"`. Existing bearer tokens and rights; each read is logged.
- Writing (`PUT`, `DELETE`) answers 405. Publishing stays a step a person takes in the product.
- Upstream marks it as beta. The route is called beta in our documentation as well.

## 7. Tests

- Golden files: product → YAML, compared with `examples/`.
- Export → import → export is equal in content.
- A product with a hidden column, exported by a reader: the column's name appears nowhere in the ZIP.
- Hostile files: YAML bomb, custom tags, 100,000 metrics, a path in `iri`, a formula with a forbidden function.
- CI job: upstream's validator over the exported files, at the fixed commit.
