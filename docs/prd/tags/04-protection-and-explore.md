# 04 · Protection and explore

Part of [PRD TAG](README.md). Phases 5 and 6.

## 1. Protection

A tag can have a level: confidential, personal, sensitive or secret. It then counts like a finding of a detector with that level.

| Tag is on | What is masked |
| --- | --- |
| a column | that column |
| a table | the columns listed in the tag; if it lists none, or the table has none of them, every column |
| a file or page | nothing in SQL, as with findings today |
| a Data Product or a link | nothing. The form says so, and offers a level only if assets or columns are chosen |

What each level does stays as it is: personal and sensitive are masked, secret is hidden, and a steward's own classification of the column wins ([GOV](../GOV-governed-data-assets.md), [DQ §5.8](../DQ-data-query.md)).

### How

Masks are worked out in one place, and tags become a second input to it:

```text
 findings with a level ──┐
                         ├─► protectedColumns() ─► deriveClassification() ─► masks, exports,
 tags with a level ──────┘        strictest wins                            SQL gateway, products, AI
```

- Changed: `derivedClassifications` and `unmatchedSensitive` in `data-query/query-catalog.service.ts`, and `governance-columns.service.ts`. Nothing behind them.
- **Read without the cache** that findings go through. Whoever adds a protecting tag expects the next query to be masked. It is one small indexed read per query.
- A tag that also creates findings is counted once: for a value from a scan, the finding is the input, so that dismissing it works as today. Values of people come from the table.
- **A value marked "No longer allowed" still protects.** So does a tag that is switched off. Only removing the tag, or its level, ends the protection.
- When a notebook stops saying a protecting tag, the protection ends with its next complete scan, as with a finding today. What a person set is not affected.
- A tag on a column that is gone protects nothing, but counts as "sensitive without a match" on that table, as a finding does. A renamed column must not become readable by accident.

### Who may loosen it

Adding a protecting tag needs the right to tag. Each of these also needs `data.unmask` on the table, or on the whole workspace for the definition:

- removing the tag or rejecting the scan's value
- lowering or clearing the level, or choosing other columns (`assertMayLoosen`, exists)
- deleting the tag
- taking *Columns* or *Assets* away from where it can be set

The answer is the one the app already gives: 403 `UNMASK_REQUIRED`, with a sentence that says what is missing.

### What people see

- Before setting it: "orders gets masked for 14 people who can read it in clear now." The number comes from existing grants; it is left out where the person may not see grants.
- In the columns table: "Personal, from the tag Customer data".
- In a query with a masked column: the reason as today, with the name of the tag.

## 2. The tag filter

```jsonc
POST /search/assets
{ "assets": { "tag": ["department:finance", "department:hr", "reviewed"] } }
```

- **Between values of one tag: any. Between tags: all.** The example means: Finance or HR, and reviewed.
- `department` alone means "has this tag with any value".
- An asset matches if the tag is on it, on one of its columns, or on the Data Product that publishes it. The row says which: "on column email".
- `tagOn: "asset" | "column" | "product"` narrows that. The tag page uses it, so that its numbers and the list agree.
- Values are compared through `value_keys`, whatever their case. For numbers, dates and periods only equality in this version. JSON and long texts can only be asked for with "has this tag".
- Only effective values count, including those no longer allowed. Removed ones do not.
- An unknown tag or value is a 400 with a suggestion, like other filters. It never returns everything.

**No guessing.** Values of old free-text tags are hidden from people without `finding.content`. For them, filtering by such a value, and the numbers per value, are refused; "has this tag" works. Otherwise somebody could find a hidden value by trying, which is exactly how masks leak elsewhere.

### Where it works

| | |
| --- | --- |
| API | `buildAssetSearchWhere` (`asset.service.ts`) for lists; `SQL_ASSET_FILTERS` and `matchSql` (`explore-overview.service.ts`) for the map, so that it stays fast. One test runs both against the same data |
| Lists | Explore, Governed, Raw; Assets of a source; *Used on* |
| Address | `?tag=department:finance&tag=reviewed`, kept when switching between views, saved with an explore view |
| AI agents | `search_assets` takes the same filter |

## 3. Colours on the map

*Colour by* has glossary, Data Products and duplicates. **Tags** is the fourth (`MAP_OVERLAYS`, `ExploreOverlayService`, `toOverlay`).

| Chosen | The legend shows | A card shows |
| --- | --- | --- |
| Tags | the tags, most used first | the share of its assets with each tag |
| one tag with choices, or a country and so on | its values, and "Not set" | the share per value |
| a label | set, not set | the share |
| text, number, JSON | set, not set | the share |

- At most 12 entries, as today; the rest is summed up as "others" with its number.
- "Not set" is grey and always last. It answers "where is the department missing?" for the eye, even without a filter for it.
- An asset with several choices counts for each of them.
- Colours are fixed per key, so that Finance looks the same on every level. People cannot choose them yet.
- A click on an entry sets the filter.
- Column tags count for their asset here.
- Old free-text tags show "set, not set" only.

## 4. Numbers

- The tag page reads `GET /tags/:id/usage`: one grouped query over effective rows.
- Every number is a link, and the list it opens has as many rows. A test checks this for every kind of place.
- The list of tags shows one total per tag from the same query for all tags at once.

## 5. How fast

Measured in phase 11 with 100,000 assets and five tags each, on the dev stack:

| | Target |
| --- | --- |
| List filtered by two tags, first page with its total | under 1 s (p95) |
| Map filtered by one tag and coloured by another | under 1 s (p95) |
| Extra time per governed query for protecting tags | under 20 ms |
| 20,000 assets tagged at once | under 30 s, and the app stays usable |
| Scan of a custom source with tags | at most 5 % slower than before |

If a target is missed, the number is written down and discussed. It is not changed quietly.
