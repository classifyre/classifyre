---
status: proposed
date: 2026-12-27
---

# Business objects are terms of the glossary, not a second vocabulary

## Context and Problem Statement

A semantic layer needs to say what tables are about: a customer has a number and a region, and an order line belongs to one customer. The glossary already has terms with a definition, a steward, a review and broader terms. Ossie and other standards treat such a model, an ontology, as something of its own. Where does it live?

## Decision Drivers

- One word per thing: nobody should define *Customer* twice
- What agents and files bring waits for a person, as in the glossary
- Can leave and enter as standard files
- PostgreSQL stays the only store ([ADR 0003](0003-postgresql-is-the-only-state-store.md))

## Considered Options

- Terms with a kind (word, business object, value type) and a table of properties
- A separate module for ontologies, linked to terms
- Properties as more kinds of the relations between terms
- A triple store with OWL and SPARQL

## Decision Outcome

Proposed: **terms with a kind, and properties beside them** (`GlossaryModelKind`, `GlossaryProperty`).

- A business object is an approved concept that says what tells one from another. Subtypes are the broader terms there already are.
- Properties are not relations: they have a name in files, a verb, a multiplicity, and may lead to a plain type. As relations they would need columns every other relation leaves empty.
- Which table holds what belongs to the **Data Product**, not to the glossary: it is drafted, checked and published with the metrics, by the people who own the table.
- **Entities stay apart.** They are single things (ACME GmbH), never part of the model, and never exported.

### Consequences

- Good: definitions, review, stewards, history and translations apply from the first day
- Good: metrics, columns and agents point to the same term
- Bad: a term has two sides, and changing its kind has to be refused while something depends on it
- Bad: the glossary reads the published versions of Data Products to say where an object is held, so *Glossary and entities* and *Governance and Data Products* now depend on each other ([G-01](../architecture/gaps.md#g-01))
- Bad: rules in an imported ontology are kept and exported, not run

### Confirmation

`apps/api/src/glossary/glossary-model.service.spec.ts` and `apps/api/src/data-products/product-semantics.service.spec.ts`; the migration `20261227220000_glossary_model_kind_check` lets only concepts have a kind.

## More Information

- PRD: [Business objects](../prd/semantic_layer/03-business-objects.md)
