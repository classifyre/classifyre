# 06 · Testing

Part of [PRD TAG](README.md). Three kinds of test: the **P0 test** guards the main path on every release, the **matrix** checks each part while it is built, the **battle test** tries to break the whole thing once it is finished.

## 1. The P0 test

File `apps/e2e/tests/flows/tags.ts`, registered in `tests/smoke.spec.ts` after the masking flow, because it needs the table and the viewer that flow sets up. It uses the shared workspace, `orders.csv` in the folder source, and **one** extra scan. Only `data-testid` selectors.

| # | Step | In | Checks |
| --- | --- | --- | --- |
| 1 | Open *Detectors & tags*, **New tag**, choose *One choice*, name it Department, add Finance and Sales, create | browser | the tag page opens; the key is `department` |
| 2 | Open `orders.csv`, **+ Add tag**, Department, Finance | browser | the card shows Finance and who set it |
| 3 | Try the value "Finanz" | API | refused, with the choices in the message |
| 4 | Run a full scan of the folder and wait | API | Finance is still there, by the same person, with the same id |
| 5 | Open Assets with the filter Department: Finance | browser | exactly `orders.csv`; the address holds the filter; a reload keeps it |
| 6 | Select two other files, **Add tag**, Department, Sales | browser | the dialog says 2; the tag page says 3 |
| 7 | Create the label Customer data with the level *personal*, for columns | API | – |
| 8 | Set it on the column `region` of `orders.csv` while the viewer may read the table | API | the viewer's next query is masked, the admin with `data.unmask` still reads it |
| 9 | The viewer tries to remove it | API | 403 |
| 10 | Remove what was made | API | the workspace is as before for the flows after it |

`@after-restart` also looks for the tag from step 2, so step 10 leaves that one alone when `SMOKE_BEFORE_UPGRADE` or `KEEP_WORKSPACE` is set.

Purging is not part of it: later flows need the findings of the shared workspace. It is covered by the matrix and by A5 and A6.

Needed test ids: `new-tag`, `tag-kind-<kind>`, `tag-kind-continue`, `tag-name`, `tag-choice-<n>`, `tag-choice-add`, `tag-create`, `tags-card`, `tag-add`, `tag-pick-<key>`, `tag-value-<key>`, `tag-filter`, `asset-select`, `bulk-add-tag`, `bulk-tag-confirm`, `tag-used-on-total`.

Run it locally:

```bash
NS=classifyre-dev RELEASE=classifyre BASE_URL=http://localhost:3000 bash scripts/smoke/seed.sh
cd apps/e2e && bunx playwright test
```

It has to pass against Kubernetes and the all-in-one image, like every P0 flow. Time it may add: 90 seconds.

## 2. Test matrix

| Part | Test | Where |
| --- | --- | --- |
| Values | every case of `tag_value_cases.json`, good and bad, for all kinds | `tag-values.spec.ts`, `test_tag_values.py` |
| Values | digits of other scripts, a last line break, a slow pattern, a pattern RE2 cannot read, `$ref` to an address | same |
| Who wins | every pair of person, own source, other source, rule, in both orders | API spec on PostgreSQL |
| Who wins | source deleted, value rejected, allowed again, two requests at once | API spec |
| Trigger | many rows in one statement; rows of two tags in one statement | API spec |
| Old tags | open, resolved, false positive, ignored; copying twice; equal counts | migration spec |
| Places | column dropped and back; link deleted and drawn again with a new id; relation renamed | API spec |
| Purge | findings, assets, source | API spec |
| Rights | every row of [01 §7](01-model-and-guard.md#7-rights) for every built-in role, an owner, a steward, a visitor | API spec |
| Hidden values | filter and numbers on a free-text tag without `finding.content` | API spec |
| Guard | every row of [01 §6](01-model-and-guard.md#6-the-guard) | CLI and `runner-augmentation.service.spec.ts` |
| Old and new | scan result without `asserted_tags` | API spec |
| Filter | list and map give the same assets for 30 combinations | API spec |
| Masks | tag on a column, a table, listed columns, a column that is gone, switched off, no longer allowed | API spec |
| Many at once | dry run equals result; a value of a person is not replaced; nothing is left after a failure in the middle | API spec |
| Screens | card, form per kind, kind list, bulk dialog, filter in the address | web specs |
| Texts | `ia-map.spec`, `vocabulary.spec`, i18n checks | existing |

The full CLI test suite is never run beside the running stack; the machine cannot carry both.

## 3. Battle test

On the skaffold stack, when phases 1 to 10 are done. Script: `development/showcase/setup/tags.py`, run with `development/showcase/run.sh tags.py battle [lose|break|wins|masks|questions|size]`. Runs that destroy something use a workspace of their own, which is deleted afterwards. Runs in *Data Product Examples* are put back with `repair`.

Each scenario gets a line in *Result*: what really happened, with numbers and the date. **A fault stays in the list with its fix; it is not replaced by the later success.** The blog post may only use numbers from here.

### A · Try to lose a tag

| # | Do | Expect | Result |
| --- | --- | --- | --- |
| A1 | Scan, then full rescan of a source with 200 tagged tables | all 200, same ids | |
| A2 | Change columns and rows of a table, scan | tags stay | |
| A3 | Drop a tagged column, scan, add it again, scan | listed as gone, then back | |
| A4 | Drop a tagged table, scan, create it again, scan | tags back on the same asset | |
| A5 | Purge findings of the source | tags stay | |
| A6 | Purge assets of the source, scan | assets with a tag of a person stay; others come back with the tags scans say | |
| A7 | Delete the source whose notebook tagged other assets | its values go, the next in line counts | |
| A8 | Stop a scan in the middle | nothing removed | |
| A9 | Kill the scan job | nothing removed | |
| A10 | Switch the tag off and on | values stay, protection stays on all the time | |
| A11 | Delete a tagged link by rescanning, let it come back | tags wait and return | |
| A12 | Restart the API in the middle of tagging 20,000 assets | all or none | |
| A13 | Copy the workspace | same tags, same value counts, same masks | |
| A14 | Upgrade from the last release with old tags | every open tag copied, watches still match | |

### B · Try to break a scan

| # | Do | Expect | Result |
| --- | --- | --- | --- |
| B1 | Key with a typing mistake on 412 assets | scan completes as *warning*, one line, right suggestion | |
| B2 | 10,000 wrong values | one line, no slower scan, short log | |
| B3 | A list, an object, `None`, a date, a `Decimal`, a pandas value, `NaN` | right or a warning, never a stop | |
| B4 | JSON of 5 MB | skipped with a warning, memory stays flat | |
| B5 | A pattern that is slow for its text | refused when the tag is saved, or stopped after 100 ms | |
| B6 | Delete the tag while the scan runs | warning | |
| B7 | Remove a choice while the scan runs | warning for later values | |
| B8 | API away for 60 seconds while `ctx.tag()` writes | tried again, then saved or a warning; nothing retired | |
| B9 | All of this in one notebook | completes, one line per problem | |
| B10 | The same notebook in the preview | the same lines | |

### C · Who wins

| # | Do | Expect | Result |
| --- | --- | --- | --- |
| C1 | Notebook says Retail, a person sets Finance, scan three times | Finance; "Scan says: Retail" | |
| C2 | The notebook changes its mind to Logistics | Finance; "Scan says: Logistics" | |
| C3 | The person chooses *use this* | Logistics | |
| C4 | The person removes the value, scan three times | stays removed | |
| C5 | Two sources say different things, scanned in turn, five times | the same one counts every time | |
| C6 | Two people save at the same moment | one wins, the other is told who and what | |
| C7 | A bulk change over assets with values of people | they stay, and are counted | |

### D · Try to see masked data

A column with the protecting tag, read by a person without `data.unmask`.

| # | Try | Expect | Result |
| --- | --- | --- | --- |
| D1 | `SELECT`, filter, sort, group by, join on it | masked before filter and sort | |
| D2 | CSV, Excel | masked | |
| D3 | `psql` and Metabase through a SQL connection | masked | |
| D4 | A Data Product that reads the table, an older version of it too | masked | |
| D5 | An AI agent over MCP | masked | |
| D6 | A query started one second after the tag was set | masked | |
| D7 | Remove the tag as investigator, curator and steward without the right | refused each time | |
| D8 | Lower the level, take *Columns* away, switch the tag off, delete it | refused, or still masked | |
| D9 | Rename the column in the database, scan | not readable by accident | |
| D10 | Guess a hidden free-text value with the filter and with the numbers per value | refused | |

### E · Questions of the business

Somebody who does not write SQL answers them in *Data Product Examples*. Written down: steps, time, and where they hesitated.

| # | Question | Expected way | Result |
| --- | --- | --- | --- |
| E1 | What must be deleted after ten years? | filter Keep for: 10 years | |
| E2 | Which tables of Finance feed the year-end close? | filter Department and Checked for year end, or the map | |
| E3 | Whom do I ask about this table? | Data contact on its Tags card | |
| E4 | Which departments use customer data? | Customer data, coloured by Department | |
| E5 | What has no department yet? | map, "Not set" | |
| E6 | Create a tag "Needs review until" and set it on ten tables | *New tag*, then many at once | |

If E1 to E4 need more than five clicks or a question, the screen is changed, not the test.

### F · Size

| # | Do | Target | Result |
| --- | --- | --- | --- |
| F1 | 100,000 assets with five tags each: list with two tags, map with colours | < 1 s (p95) | |
| F2 | Tag 20,000 assets at once | < 30 s, others can go on working | |
| F3 | A tag with 500 choices in form, filter and map | usable, 12 in the legend | |
| F4 | Scan of 10,000 assets with five tags each | at most 5 % slower | |
| F5 | Copy the tags of the largest dev workspace | time written down before the release | |

## 4. By hand, per phase

Light and dark, 375 px wide, German, the keyboard only, and a screen reader once over the form and the card. As curator, viewer and visitor. Never with the shared accounts of other setups changed.
