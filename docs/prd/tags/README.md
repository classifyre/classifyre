# PRD TAG · Tags people can trust

| | |
| --- | --- |
| **Status** | In work since 2027-01-02, on the branch `feat/business-tags`, one commit per phase. The product owner gave the go for all phases that day |
| **Size** | L: these documents, twelve phases, and one optional phase |
| **Depends on** | [GOV · Governed data assets](../GOV-governed-data-assets.md) (owners, stewards, column classification), [DQ · Data query](../DQ-data-query.md) (masks), [DP · Data Products](../DP-data-products.md), [IAM](../IAM-access-management.md) (rights) |
| **Decision record** | [ADR 0020](../../adr/0020-tags-have-typed-values-and-their-own-store.md), proposed |

| File | Read it for |
| --- | --- |
| this file | why, decisions, rules, phases, risks |
| [01 · Model and guard](01-model-and-guard.md) | the kinds of tag, how they are stored, who wins, rights, API, every warning |
| [02 · Notebooks and editor](02-notebooks-and-editor.md) | what changes for custom sources and augmentation, and what the editor offers |
| [03 · Web](03-web.md) | every screen, what is reused, words, information architecture |
| [04 · Protection and explore](04-protection-and-explore.md) | masks, the tag filter, the map |
| [05 · Rules](05-rules.md) | optional: tags that set themselves |
| [06 · Testing](06-testing.md) | P0 test, test matrix, battle test |
| [07 · Example workspace and blog post](07-example-workspace-and-post.md) | tags in *Data Product Examples*, screenshots, the post and its animations |

## 1. Why

An auditor asks: "Which tables hold customer data that must be deleted after ten years?" A company answers this with tags, if it can trust them. Today Classifyre has tags only for people who write Python:

| What is wrong today | Where it comes from |
| --- | --- |
| Nobody can set a tag in the app | the tag editor ends in a Python snippet |
| A value can be anything: "Finance", "finanz", "Fin." | a tag has a label and a priority, but no type |
| "Department = Finance" looks like a problem with a priority | the value is stored as a finding |
| A scan can take a tag away, and "Purge findings" deletes it | findings are resolved and purged, and tags are findings |
| One wrong key in `ctx.tag()` refuses the whole batch and stops the notebook | the API answers 400, the SDK raises |
| Nobody can filter assets by a tag, or tag a column, a Data Product or a link | there is no such filter and no such place |
| Curators govern assets but may not tag them | the role lacks `asset.tag` |

## 2. Goals and non-goals

**Goals**

1. A steward creates a tag without code: first its kind, then a short form.
2. A value is checked against the tag, in the app and in notebooks, by the same rules.
3. Tags can be set on assets, columns, Data Products and lineage links, one by one or many at once.
4. What a person set stays: after a rescan, a full rescan, a purge, or another value from a notebook.
5. A tag can protect data: its level masks columns everywhere they are read.
6. Assets can be found by tags, and the map shows where a tag is used.
7. A problem with a tag never fails a scan. It always leaves a warning.

**Not now**

| Left out | Why |
| --- | --- |
| A level per value (Sensitivity = Secret masks, Public does not) | The detector level belongs to the whole tag. Use one tag per level, or classify the column. Can be added later without changing stored values |
| People, groups and glossary terms as values | Owners and stewards already say who; terms already say what it means |
| Tags that flow along the lineage | Right for some tags and wrong for others. Masks already stay on through Data Products |
| A filter "tag missing" | Useful, but a question of completeness that belongs to governance checks |
| Webhooks when a tag changes | No one asked; the activity records it |
| Notebooks that tag Data Products or links | Notebooks write about data they read. People tag the rest |

## 3. What others do

Read on 2027-01-02. Every claim is checked again before it is used in the blog post.

| | Databricks governed tags | DataHub | OpenMetadata | Classifyre, planned |
| --- | --- | --- | --- | --- |
| Value | one from a list of allowed texts | tags are labels; *structured properties* have types | a tag in a classification | seven kinds: choices, business values, numbers and dates, pattern, JSON |
| Who may set it | separate rights to create, manage and assign | – | – | separate rights, and "owners and stewards only" per tag |
| A value leaves the list | stays on objects, cannot be set again | values can only be added | – | stays, marked "No longer allowed", cannot be set again |
| A person and a machine disagree | not described | not described | not described | the person wins, the other value stays visible |
| On lineage links | not described | not described | not described | yes |
| Effect | access policies | – | – | masks |
| Assign by rule | yes, with a dry run first | – | – | phase 13, optional |

"–" and "not described" mean: not on the pages we read. Those were: Databricks [governed tags](https://docs.databricks.com/aws/en/admin/governed-tags/) and [automated assignment](https://docs.databricks.com/aws/en/admin/governed-tags/automate-tag-assignment), DataHub [tags](https://docs.datahub.com/docs/tags) and [structured properties](https://docs.datahub.com/docs/features/feature-guides/properties/overview), OpenMetadata [tags](https://docs.open-metadata.org/v2.1.x/how-to-guides/guide-for-data-users/tags). The custom properties of OpenMetadata were not read yet.

## 4. Approaches and decisions

### Where the value of a tag lives

| Option | For | Against |
| --- | --- | --- |
| **A table of its own, `tag_assignments` (chosen)** | Nothing a scan does can remove it; works for columns, products and links; can be filtered fast | One more table, and existing tags have to be copied |
| Keep it as a finding | Nothing to build for scans | Findings are resolved and purged, carry a priority, and cannot belong to a product or a link |
| In the metadata of the asset | Simple | Every scan overwrites it; no history, no author |
| As a glossary term | Terms are already linked to assets | A term has a meaning but no value, and "Keep for = 10 years" needs one |

### Where a tag is defined

| Option | For | Against |
| --- | --- | --- |
| **Stays a custom detector of type Tag (chosen)** | One list, one key, one set of rights; notebooks and exports keep working | A tag that is set by hand is not really a detector; the page name has to say both |
| An object of its own | Cleaner idea | Two places with keys notebooks use, a migration of every tag, a new menu entry |

### All decisions

| # | Decision | State |
| --- | --- | --- |
| T1 | The level of a tag masks the columns it is on. The value of the tag is not hidden | **Decided** by the product owner, 2027-01-02 |
| T2 | What a person set wins over a scan. The other value stays visible as "Scan says: Sales" | **Decided**, 2027-01-02 |
| T3 | Columns can be tagged | **Decided**, 2027-01-02 |
| T4 | Rules that set tags are the last phase, and optional | **Decided**, 2027-01-02 |
| T5 | The page is called **Detectors & tags** | Approved with the plan, 2027-01-02. Renames a sidebar entry |
| T6 | New tags create no findings unless switched on. Existing tags go on creating them | Approved with the plan |
| T7 | The free text `tags` of Data Products is called **Keywords** | Approved with the plan |
| T8 | The curator role gains the right to tag | Approved with the plan |
| T9 | The kind of a tag is fixed once it has a value. Two exceptions: one choice may become several choices, and an old free-text tag may get a kind once ([01 §3](01-model-and-guard.md#3-changing-a-tag-that-is-in-use)) | **New here, please check** |
| T10 | A value removed by a person stays removed, whatever a scan says later, until a person allows it again | **New here, please check** |
| T11 | If two notebooks disagree, the source the asset belongs to wins, then the one that said it first. The newest would flip with every scan | **New here, please check** |
| T12 | Values of old free-text tags stay as hidden as the findings they came from, and cannot be used as a filter by people who may not read them | **New here, please check** |

## 5. How it fits together

```text
 People                     Notebooks                        Rules (optional)
 app · bulk · AI agent      Asset(tags=) · asset.tag()       "every table in finance.*"
        │                   ctx.tag()                               │
        │                        │ 1st check: early warning         │
        ▼                        ▼                                  ▼
 ┌──────────────────────────────────────────────────────────────────────┐
 │ TagAssignmentsService: checks the value, the place and the right      │
 │ the only code that writes tag_assignments                             │
 └───────────────────────────────┬──────────────────────────────────────┘
                                 ▼
          tag_assignments: PERSON  ›  SCAN  ›  RULE   → one "effective" row
                                 │
      ┌──────────────┬───────────┼───────────────┬──────────────────┐
      ▼              ▼           ▼               ▼                  ▼
  Tags card       filter     colours of      masks in queries,   finding
  and columns     in lists   the map         exports, products   (only if switched on)
```

## 6. Rules

| # | Rule |
| --- | --- |
| R1 | **Person, then scan, then rule.** A scan or a rule never changes or deletes what a person set or removed. |
| R2 | **One value counts** per tag and place. Every screen, filter and mask reads the same one. |
| R3 | **A tag problem never fails a scan.** It is skipped, counted and named in a warning. |
| R4 | The API decides if a value is right. The check in the CLI only warns earlier. Nothing reaches the table unchecked. |
| R5 | Changing a tag never rewrites or deletes values by itself. What no longer fits is marked. |
| R6 | A protecting tag can be added by everyone who may set it, but only people with `data.unmask` can take it away. |
| R7 | A tag is never an excuse to see more: who may not read a table cannot learn its rows from a tag, a count or a filter. |
| R8 | Every change says who did it and when, and shows in the activity. |
| R9 | No new service, queue or cache. PostgreSQL holds everything. |

## 7. Phases

One commit per phase on the branch `feat/business-tags`, reviewed as one pull request. Every commit works and passes CI on its own, brings all seven languages, updates [the IA files](../../../apps/web/ia/README.md), adds a note in `changelog.d/` if people notice it, and is tried on the skaffold stack.

### Phase 0 · Documents

- [x] These files, ADR 0020 (proposed), the planned entries in the IA files
- [x] The product owner said go, 2027-01-02. T9 to T12 and the questions in §9 stay open for the review of the pull request

### Phase 1 · Types and store → [01](01-model-and-guard.md)

- [x] Optional fields in `TagPipelineSchema`; models generated for TypeScript and Python
- [x] `packages/schemas/src/tag-values.ts` and the shared file `tag_value_cases.json`
- [x] Table, trigger, and the copy of existing tags
- [x] `apps/api/src/tags`: service, endpoints, rights, activity. The endpoints for the tag page come with phase 3, for many at once with phase 4
- [x] "Purge assets" spares assets a person tagged

**Done when** a value set through the API is still there after a full rescan, "Purge findings" and "Purge assets", and every open old tag was copied (equal counts).

### Phase 2 · Scans and guard → [01 §6](01-model-and-guard.md#6-the-guard), [02](02-notebooks-and-editor.md)

- [x] The CLI checks values with the schema the API sends
- [x] Lists and objects as values; tags on columns
- [x] `asserted_tags` in the scan result; the API writes SCAN rows
- [x] `ctx.tag()` keeps what is right and skips what is not
- [x] The preview shows the same warnings
- [x] First tests for `runner-augmentation.service.ts`, which had none
- [x] The page of a scan shows what was skipped, in every language

**Done when** a notebook with every problem of the guard table completes, with one warning per problem.

### Phase 3 · Create a tag → [03 §2–4](03-web.md#2-the-list)

- [ ] Sidebar and page name, filter *Detectors / Tags*, button **New tag**
- [ ] Choice of the kind, form with steps, tag page

**Done when** each of the seven kinds was created and edited in the browser, with the keyboard only, on a phone width and in German.

### Phase 4 · Set tags → [03 §5–9](03-web.md#5-the-tags-card)

- [ ] Tags card, columns, Data Products and Keywords, links, many at once

**Done when** a curator can do all of it and a viewer can only read.

### Phase 5 · Explore → [04 §2–4](04-protection-and-explore.md#2-the-tag-filter)

- [ ] Filter in the API, lists and map; colours on the map; numbers on the tag page; three tools for AI agents

**Done when** every number on a tag page opens a list with exactly as many rows.

### Phase 6 · Protection → [04 §1](04-protection-and-explore.md#1-protection)

- [ ] Tags as a second input to the masks, `data.unmask` to take one away
- [ ] The step *Who and effect* shows the level; until then it is hidden

**Done when** a tagged column is masked in a query, an export, the SQL gateway, a Data Product and for an AI agent.

### Phase 7 · Editor → [02 §5](02-notebooks-and-editor.md#5-the-editor)

- [ ] Keys, types and allowed values are offered; an unknown key is underlined

**Done when** a new tag is offered without reloading the app.

### Phase 8 · P0 test → [06 §1](06-testing.md#1-the-p0-test)

- [ ] `apps/e2e/tests/flows/tags.ts`: create, set, rescan, find, protect

**Done when** it is green on skaffold together with the rest of the suite.

### Phase 9 · Documentation → [07 §5](07-example-workspace-and-post.md#5-documentation)

- [ ] Rewritten tag page, a guide "Use tags", and the pages that mention tags

### Phase 10 · Example workspace → [07 §1](07-example-workspace-and-post.md#1-the-tags-of-the-example-workspace)

- [ ] Ten tags across *Data Product Examples*, made by a step that can be repeated

**Done when** its checks and the existing checks of the workspace pass.

### Phase 11 · Battle test → [06 §3](06-testing.md#3-battle-test)

- [ ] Every scenario is run on skaffold, and its result is written down
- [ ] What breaks is fixed, with a test

**Done when** no scenario is without a result and nothing loses a tag or shows masked data.

### Phase 12 · Blog post → [07 §3](07-example-workspace-and-post.md#3-the-blog-post)

- [ ] Two rough looks of the animations, **then a person chooses**
- [ ] Post, four animations and five screenshots, in seven languages

Screenshots for the documentation and the post are taken after phase 11.

### Phase 13 · Rules, optional → [05](05-rules.md)

- [ ] "Every asset that matches this gets that value", with a preview first

## 8. Risks

| Risk | What we do |
| --- | --- |
| Copying existing tags is slow in a large workspace (3 million findings) | One insert over the findings of tag detectors only. Measured on a copy of the largest dev workspace before it is merged |
| The value exists twice when a tag also creates findings | The table is the value, the finding only an effect. A test compares them after every kind of scan |
| A protecting tag masks a table for everybody by mistake | Such a tag starts with "owners and stewards only", the app says what will be masked, and the activity shows who did it |
| Two libraries check values differently | One compiled schema, no `format`, and one file of cases that both test suites run |
| A pattern somebody wrote is slow | Patterns must be readable by RE2, and the API runs them with a time limit |
| Tags become a second glossary | Words in the form: a *term* says what something means, a *tag* records a fact about it. The form links to the glossary |
| The example workspace reaches the showcase before the release does | The copy notes name the version it needs |

## 9. Questions for the reader

1. Are T9 to T12 right?
2. An old tag finding that was marked *false positive* or *ignored* is copied as "removed by a person", so that it does not come back ([01 §5](01-model-and-guard.md#5-tags-that-exist-today)). Right?
3. Is ten tags the right amount for the example workspace, or is it too much for a visitor?
