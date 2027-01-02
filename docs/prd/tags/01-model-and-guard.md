# 01 · Model and guard

Part of [PRD TAG](README.md). Phases 1 and 2.

## 1. Kinds of tag

The kind is chosen first, because it decides everything else.

| Kind | Examples | What is set up | Stored value |
| --- | --- | --- | --- |
| **Just a label** | Reviewed, Legal hold | nothing | `true` |
| **One choice** | Department | the choices | `"finance"` |
| **Several choices** | Used in regions | the choices | `["at", "de"]` |
| **Business value** | Data contact, Keep for | which one (next table) | text or number |
| **Basic value** | Review date, Number of users | the type, optional limits | text, number or yes/no |
| **Pattern** | Cost center | regular expression, an example | text |
| **JSON** | Retention rule | JSON Schema, an example | object |

### Business values

These are checked and shown like what they are: an email address is a link to write one, a country has its name in the language of the reader.

| Type | Stored as | Shown as | Check |
| --- | --- | --- | --- |
| Email address | `data@bergfeld.example` | link | one `@`, a domain with a dot, no spaces |
| Web address | `https://…` | link | `http` or `https` only |
| Phone number | `+43123456789` (E.164) | as stored | `+`, then 7 to 15 digits |
| Country | `AT` (ISO 3166-1) | Austria | in the list |
| Currency | `EUR` (ISO 4217) | EUR · euro | in the list |
| Language | `de` (ISO 639-1) | German | in the list |
| Percentage | `12.5` | 12.5 % | 0 to 100 |
| Period | `P10Y` (ISO 8601, one unit) | 10 years | number and days, months or years |

Names of countries, currencies and languages come from `Intl.DisplayNames`, so there is nothing to translate. Lists of codes live in `packages/schemas` with the date they were taken.

### Basic values

Text (length), whole number and decimal number (smallest, largest), yes/no, date (earliest, latest), date and time (with a time zone).

### Choices

A choice has a **key** (used by notebooks and filters, fixed), a **label**, an optional description, a place in the order, and can be **switched off**. A notebook may write the key or the exact label; the key is stored. A label that equals the key of another choice is refused when the tag is saved.

### Limits

1,000 characters per text · 64 KB per JSON value · 500 choices per tag · no `$ref` to another file or address.

## 2. Stored as

### The definition

Nothing new to manage: a tag stays a `CustomDetector` whose pipeline type is `TAG`. `TagPipelineSchema` in `packages/schemas/src/schemas/all_detectors.json` gets four **optional** fields:

```jsonc
{
  "type": "TAG",
  "label": "Department",
  "severity": "info",
  "value": {                                  // missing = free text, as before
    "kind": "choice",                         // label | choice | business | basic | pattern | json
    "multiple": false,
    "options": [
      { "key": "finance", "label": "Finance", "description": "Ledger, invoices, tax" },
      { "key": "hr", "label": "HR", "active": false }
    ]
  },
  "applies_to": ["asset", "column", "data_product"],   // also "link"; missing = asset
  "assignable_by": "taggers",                 // or "stewards"; missing = taggers
  "report_finding": false                     // missing = true, as before
}
```

The protection level uses `columnClassification` and `classifiedColumns`, which every custom detector already has. Name, key, description and on/off are those of the detector.

### The assignment

New table `tag_assignments` in the schema of the workspace. Only `TagAssignmentsService` (`apps/api/src/tags`) writes it.

| Column | |
| --- | --- |
| `id` | |
| `tag_id` | → `custom_detectors`, cascade |
| `target_type` | `ASSET` · `COLUMN` · `DATA_PRODUCT` · `LINK` |
| `asset_id`, `column_name` | for assets and columns; cascade with the asset |
| `data_product_id` | for products; cascade |
| `link_from_id`, `link_to_id`, `link_relation` | for links; cascade with either asset |
| `target_key` | one text for all of them, such as `column:<asset>:<name>`. PostgreSQL generates it from the columns above |
| `origin` | `PERSON` · `SCAN` · `RULE` |
| `asserted_by_source_id`, `asserted_by_runner_id` | which source's notebook said it, and in which scan; cascade with the source |
| `state` | `SET` · `REJECTED` (a person removed it) |
| `value` | `jsonb` |
| `value_keys` | `text[]`, for filters: the choices, or the value in lower case. Empty for JSON and for text over 200 characters |
| `valid` | false when the value no longer fits the tag |
| `effective` | the one that counts |
| `set_by`, `created_at`, `updated_at` | |

Indexes: unique on tag, target, origin and source; unique on tag and target where `effective`; GIN on `value_keys` where `effective`; asset; product.

### Who wins

```text
PERSON  ›  SCAN by the asset's own source  ›  SCAN by another source, the oldest first  ›  RULE
```

- A database trigger sets `effective` whenever a row for the same tag and target is added, changed or removed, also when a source is deleted. So no reader can get it wrong. Triggers are already used in `20261001120000_glossary_model`.
- **REJECTED also counts as a decision.** It is the effective row, and it means "no value". Whatever scans say later stays visible on the card, but does not count until a person sets a value or allows the scan's value again.
- A value that is no longer valid stays effective. It is marked, not dropped (R5).
- With *several choices*, the value of a person replaces the whole list of a scan. Lists are not mixed.

### Links

A link is known by its two ends and its relation, **not** by the id of its row: connections are deleted and drawn again. Only links between two assets can be tagged.

- If a scan no longer finds the link, its tags wait. The tag page lists them as "Link not there now". When the link returns, so do they.
- Changing the relation of a link by hand (`updateEdge`, manual links only) moves its tags with it, in the same transaction.

### Columns

Known by the exact name. If a column is dropped, its tags wait in the same way. A renamed column is a new column: the old tag stays listed under "Columns that are gone", with an action to move it.

### Data Products

A tag belongs to the product, not to one version, and does not create a new version.

## 3. Changing a tag that is in use

| Change | What happens |
| --- | --- |
| Name, label, description, label of a choice, order | applies everywhere at once |
| Add a choice | fine |
| Switch a choice off | it cannot be set again. Existing values stay, marked **No longer allowed** |
| Remove a choice | only while nothing uses it; otherwise the form offers to switch it off |
| Narrow a limit, a pattern or a JSON Schema | existing values that no longer fit are marked. The form says how many **before** saving |
| One choice → several choices | fine, every value becomes a list of one |
| Another kind | refused once a value exists, with one exception below |
| Key | can be renamed, as today. Values stay. Notebooks that use the old key get a warning (§6), and the form says so before saving |
| Places it can be set on | existing tags on a place that is no longer allowed stay, marked |
| Switch the tag off | values stay and are still shown, greyed. Nothing new can be set. **Protection stays on** |
| Delete the tag | the question names how often it is used, by place. Its values go with it. A protecting tag needs `data.unmask` |

**An old free-text tag may get a kind once.** The form reads its values and offers them as choices: "Finance (212), finanz (4), Fin. (1)". Each can become a choice or be merged into another one. What is left out is marked. This is the only place where values are rewritten, and a person asks for it.

After a definition changed, `valid` is worked out again in the same request. Each **different** value is checked once, however many assets have it, so this stays fast without a background job.

## 4. One check, two runtimes

```text
definition ──► compileTagValue()  ──►  JSON Schema ──┬─► API and web: ajv
               packages/schemas/src/tag-values.ts    └─► CLI: jsonschema (sent with the scan)
```

- **Only TypeScript understands the definition.** The CLI gets a finished JSON Schema for every active tag from `buildRuntimeTagDetectors` and runs it. It does not know what a "period" is.
- **No `format` keyword.** Libraries disagree about it. Business values become patterns and lists.
- **Patterns mean the same in both languages:** they match the whole value, `\d` and `\w` are written out as `[0-9]` and `[A-Za-z0-9_]`, and line breaks are refused. In Python, `$` also matches before a last line break, and `\d` matches digits of other scripts.
- **Slow patterns:** a pattern must be readable by RE2 (`patternProblem` in `governance/quality-pattern.ts`), also inside a JSON Schema. The API gives `ajv` an engine of its own (`code.regExp`) built on `compileUserPattern`, which stops after 100 ms. In the CLI, patterns run with RE2 where it is installed; otherwise the CLI leaves them to the API (R4).
- **`packages/schemas/src/tag_value_cases.json`** lists good and bad values for every kind. `tag-values.spec.ts` and `apps/cli/tests/test_tag_values.py` both run all of them.

## 5. Tags that exist today

A migration copies them. No tag has to be set up again.

| Finding today | Becomes |
| --- | --- |
| Open, type `tag:…` | a SCAN row with the same value, by the source that said it |
| Marked *false positive* or *ignored* by a person | REJECTED, so that the next scan does not bring it back |
| Resolved | nothing: the source had stopped saying it |

- One `INSERT … SELECT` limited to findings of tag detectors. It can run twice without harm.
- Old tags have no `value`, so they stay free text, and go on creating findings. Watches, incidents and priorities built on them keep working.
- **Visibility.** A finding hides its content from people without `finding.content`. The copied values of free-text tags keep that rule, wherever they are shown, counted or filtered. Typed tags are plain facts for everyone who may see the asset, and the form says so: "Everyone who can see the asset sees this value."

When a tag creates findings, the two sides stay together: marking its finding as a false positive removes the tag there, and removing the tag resolves the finding.

## 6. The guard

A tag problem never fails a scan. Each problem is reported **once per tag and reason**, with a count and up to three names, so that 10,000 wrong values give one line.

| Problem | What happens | Warning |
| --- | --- | --- |
| No tag has this key | skipped | `Tag "departmnt" does not exist, skipped on 412 assets (orders, invoices, customers …). Did you mean "department"?` |
| The tag is switched off | skipped | `Tag "department" is switched off, skipped on 412 assets (…).` |
| Value is not allowed | skipped | `Tag "department" needs one of its choices (finance, hr, sales), got "Finanz", skipped on 4 assets (…).` |
| Wrong type | skipped | `Tag "keep_for" needs a period such as P10Y, P6M or P30D, got "ten years", skipped on 1 asset (contracts).` |
| Several values for a tag with one | the first one counts | `Tag "keep_for" takes one value and got several on 1 asset (orders). The first one counts.` |
| Value too long or too large | skipped | `Tag "retention_rule": the value is over 64 KB, skipped on 1 asset (…).` |
| Not for this place | skipped | `Tag "customer_data" can only be set on columns, skipped on 3 assets (…).` |
| The column does not exist | skipped | `Tag "customer_data" names a column that does not exist ("e_mail"), skipped on 1 asset (customers).` |
| `tags=` has the wrong shape | skipped | `Tags must be a dictionary of key and value, got text, skipped on 1 asset (orders).` |
| Only stewards may set it | skipped | `Tag "legal_hold" is set by owners and stewards only, skipped on 2 assets (…).` |
| A person set another value | both kept | `Tag "department": a person set another value on 2 assets (orders, returns). Theirs counts.` |
| A person removed it | both kept | `Tag "department" was removed by a person on 1 asset (orders). It stays removed.` |
| The asset is unknown (`ctx.tag()`) | skipped | `ctx.tag(): 3 assets do not exist in this workspace, skipped.` |
| The API cannot be reached (`ctx.tag()`) | tried again, then skipped | `ctx.tag(): 120 tags could not be saved. Tags from earlier scans were left as they are.` |

- "Did you mean" and the list of choices appear only where they are short: one suggestion, at most ten choices.
- A scan with such warnings ends as *warning*, not as *error*. The two lines about a decision of a person are **notes**: they are on the page of the scan, and the scan stays *completed*. They would come back with every scan, and a colour that is always there is soon ignored.
- All sentences, in the words of the code: [`tag_problem_cases.json`](../../../packages/schemas/src/tag_problem_cases.json), run by the tests of the API and the CLI. The app shows each problem in the language of the reader.
- **Nothing is retired after a failed write.** If tags could not be saved, the run counts as partial, so the tags of earlier runs stay.
- Values of free-text tags are never printed in a warning. They may be personal data.
- An `asset` that `ctx.tag()` is not meant for (one of its own source) is a warning too, no longer a stop.

**In the app and the API** a person gets the same check at once, as an error beside the field. There the request is refused, because somebody is there to correct it.

### How a scan writes

1. The CLI checks what the notebook said, and adds `asserted_tags` to each asset in the scan result: key, value, column. This is an optional field. Findings of an older CLI are not read for tags: the first scan after the update looks at every asset with tags again, because what decides about that (step 3) has changed.
2. The API checks again, writes SCAN rows for this source as the last step of saving an asset, and returns its problems to the scan. At its end, the scan stores them with itself (`runners.tag_problems`).
3. Unchanged assets are skipped by the scan cache. The definition of a tag therefore belongs to what decides whether an asset was already looked at: a new choice has to reach assets that were skipped for it, without a full rescan.
4. When everything the source has to say about an asset was heard, SCAN rows **of this source** on it that were not said again are deleted. PERSON rows are never touched.

`POST /runners/:id/augmentations/tags` answers `{ written, skipped, problems[] }`. It answers 400 only when the request itself is unreadable.

## 7. Rights

| To do this | needs |
| --- | --- |
| See tags and their values | seeing the asset or Data Product |
| See values of old free-text tags | `finding.content`, as for findings |
| Create, change, delete a tag | `detector.manage` |
| Set or remove a tag on an asset, column or link | `asset.tag`, or being its owner or steward, or `asset.govern` |
| … if the tag says "owners and stewards only" | being its owner or steward, or `asset.govern` |
| Set or remove a tag on a Data Product | the right to edit that product |
| Remove or reject a protecting tag, lower its level, delete it | also `data.unmask` |

- **Curator gains `asset.tag`.** With it come connections and saved explore views, which the same right covers today. Curators already decide about entities and duplicates, so this fits them.
- For a link, being owner or steward of **one** of its two assets is enough.
- Visitors of a public workspace see tags and change nothing.
- An AI agent has the rights of the person whose token it uses, never more.

## 8. API

| Call | Does |
| --- | --- |
| `GET /tags` | all tags with kind, places, choices and how often they are used |
| `GET /tags/:id/usage` | numbers by value and by place |
| `GET /tags/:id/assignments?type=&value=&cursor=` | where it is set |
| `GET /tags/on?target=asset:<id>` | all tags on one place, each with the value that counts and what others say. For an asset also its columns |
| `PUT /tags/:id/assignments` | `{ target, value }` |
| `DELETE /tags/:id/assignments?target=…` | removes a person's value; if a scan says one too, stores REJECTED |
| `POST /tags/:id/assignments/allow-scan` | `{ target }` takes back what a person set or removed here: the scan's value counts again. This is *use this* on the card |
| `POST /tags/:id/assignments/bulk` | `{ action, value, ids \| filter, dryRun }`, at most 20,000 assets |

- **Creating a tag** stays `POST /custom-detectors`. Its validation moves into one function that the tag form uses too.
- **Many at once** is one transaction: everything or nothing, also if the API restarts in the middle. The answer says how many were set, were already so, or were not allowed. With `dryRun` it says the same and writes nothing.
- **Two people at once:** `PUT` takes the `updatedAt` the person saw (`seenUpdatedAt`). If it changed, the answer is 409 and the card loads the new value and its author.
- **Activity:** one entry per change; one entry for a bulk change, with its number and filter.
- AI agents get `list_tags`, `set_tag` and `remove_tag`, and `search_assets` learns the filter. Each tool asks for the rights above.

## 9. What stays when something goes

| Goes | Its tags |
| --- | --- |
| Finding resolved or purged | stay |
| "Purge assets" | assets with a decision of a person stay, like owned ones (`protectedAssetWhere`). So do assets with a protecting tag from anywhere: a rescan would bring the table back without its mask until the other source is scanned too |
| Asset not found by a scan | stay, the asset is marked deleted as today |
| Source deleted | go with its assets; what its notebook said about other assets goes too |
| Data Product deleted | go |
| Workspace copied | copied, `effective` included, since triggers are off during a copy |
