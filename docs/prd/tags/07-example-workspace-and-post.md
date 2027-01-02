# 07 · Example workspace and blog post

Part of [PRD TAG](README.md). Phases 9, 10 and 12.

## 1. The tags of the example workspace

The workspace `data-product-examples` (48 Data Products of an outdoor retailer) gets ten tags. Together they show every kind, every place, and each answers a question somebody really asks. They are made by a step that can be repeated:

```bash
development/showcase/run.sh examples.py tags    # or all steps, as today
development/showcase/run.sh examples.py check
```

Files: `development/showcase/setup/tags.py` (definitions, where each one goes, checks), a call in `examples.py` before `check`, a section *Tags* in `EXAMPLES.md`. The people and groups stay as they are.

| Tag | Kind | Set on | Shows |
| --- | --- | --- | --- |
| **Department** | one choice: Finance, Retail, Marketing, Supply Chain, Data Science, IT | every scanned table and all 48 Data Products | map in colours, filter |
| **Used in regions** | several choices: Austria, Germany, Switzerland, United Kingdom | `shop.stores`, `shop.customers`, `shop.orders`, `ledger.cost_centers`, products on sales | several values |
| **Data contact** | email address | every scanned table and every product | whom to ask |
| **Keep for** | period | 10 years: `ledger.*`; 3 years: `shop.customers`, `support.tickets`; 90 days: clickstream and web sessions | the question of the auditor |
| **Currency** | currency | columns that hold one currency: `journal_entries.amount_eur`, `budgets.budget_eur`, amounts in euros of the products | business value on a column |
| **Cost center** | pattern `CC-[A-Z0-9-]+` | products and tables of Finance, Data Science, IT | pattern |
| **Retention rule** | JSON: after which event, how long, what happens then | `shop.customers`, `support.tickets`, `ledger.invoices` | JSON with a shape |
| **Customer data** | label, masks as *personal* | columns: `customers.full_name`, `email`, `phone`, `birth_date`; `tickets.message`; `stores.manager_email` and `manager_phone` | protection |
| **Checked for year end** | label, only owners and stewards | `ledger.invoices`, `ledger.journal_entries`, the dbt models behind *Monthly Close*, and the links between them | links |
| **Load type** | one choice: Full copy, New rows only, Live | tables of Finance and Shop, **written by an augmentation notebook**; two corrected by Markus Ebner | "Scan says" |

Three differences to the approved plan, found while reading the kit:

- *Load type* was planned for the tables of the custom source. That source, Weather, has one table. An augmentation notebook on Finance and Shop gives more to see.
- *Department* follows the teams that exist in the kit, so Supply Chain instead of Logistics, and IT is added.
- *Currency* goes only on columns that hold one currency. Invoices have three.

Names of cost centers and departments come from `seed/examples.py`. Data contacts are addresses of teams, such as `finance-data@bergfeld.example`, never of people.

### Well filled

- Every tag has a meaning of one or two sentences; every choice has a description.
- Every scanned table and every product has Department and Data contact.
- Every tag is used at least three times. No value is "No longer allowed".
- The tags say nothing that contradicts a description, an owner or a term that is there.
- The Overview text of the workspace gets one sentence about tags, and the product *Built outside 03 · dbt Table: Monthly Close* one about its tagged links.

### Checks added to `check`

1. All ten definitions are as in `tags.py`, and every rule above holds.
2. `ana.petrovic` sees the products as before. Columns that were readable and are masked now are listed, and each one is on purpose.
3. A rescan of Finance changes no tag.
4. "Scan says" is shown on exactly two tables.
5. The filter Keep for: 10 years returns the tables of the ledger.
6. All checks of the 48 products still pass. At most two setup lanes run at once.

**Careful with *Customer data*.** Several products show customers on purpose (cohorts, segments). Before the tag is set, a dry run lists every product whose result would change. If a teaching example would lose its point, the tag moves to another column.

### To the showcase

The owner copies the workspace. The section in `EXAMPLES.md` says: the showcase has to run a release with tags first; `dumpsrc.sh`, `transform.py` and `land.sh` carry `tag_assignments` like any other table; `cmp3.py` has to count it; what to click through afterwards.

## 2. Screenshots

Taken after the battle test, from the example workspace on skaffold, light, at double resolution, 1440 px wide, as `helena.brandt`. WebP, each under 100 KB where possible, with a text that says what can be seen. No names of real people and no secrets.

| # | Picture | Used in |
| --- | --- | --- |
| S1 | Choosing the kind of a new tag | docs, post |
| S2 | The form of *Department* with its choices | docs, post |
| S3 | The Tags card of `invoices` with "Scan says" | docs, post |
| S4 | Assets, filtered by Keep for: 10 years and Department: Finance | docs, post |
| S5 | The map, coloured by Department | docs, post |
| S6 | The columns of `customers`, masked by *Customer data* | docs, post |
| S7 | Adding a tag to many assets, with the numbers | docs |
| S8 | A scan with tag warnings | docs |

## 3. The blog post

`apps/marketing/content/blog/articles/business-tags-that-survive-scans/index.mdx` and the six translations. [apps/marketing/AGENTS.md](../../../apps/marketing/AGENTS.md) applies: words of the app, labels as the app shows them, only what exists.

**For** people who answer for data and do not write code: data governance, privacy, finance. **Promise:** after reading, they can set up five useful tags, in any tool.

**Working title:** "Data Tags That Survive the Next Scan". The title, the address and the search words are settled when the post is written, after looking at what people search for (data tagging, governed tags, data classification tags, metadata tagging, tag governance).

| # | Section | Says |
| --- | --- | --- |
| 1 | The question | An auditor asks which tables hold customer data that has to go after ten years. There is a spreadsheet. It has three spellings of Finance, and it is from March |
| 2 | Why tags stop being true | Anyone types anything. A machine overwrites a person. The tag changes nothing, so nobody looks after it. Nobody can find what is tagged |
| 3 | What a useful tag needs | A fixed kind of value · a person whose word counts · an effect · a way to find it. Four short parts, each with one picture |
| 4 | Your first five tags | A table to copy: department, contact, keep for, customer data, checked. With kind, who sets it, and where. Works without Classifyre |
| 5 | How it looks | The same five in Classifyre: S1 to S6, little text |
| 6 | We tried to lose a tag | What the battle test did and what happened, with its numbers. Faults we found and fixed are named |
| 7 | How others do it | Databricks, DataHub, OpenMetadata: a fair table, every line with a link, read again on the day. What they do better is in it |
| 8 | What tags are not for | Meaning belongs in a glossary, problems in incidents, rights in groups |
| 9 | Questions | Tag or glossary term? Tag or classification? How many tags? Who should set them? What about tags in the source system? |
| – | Try it | the live workspace and the download, through the parts other posts use |

Rules for the text:

- The setup is "a typical outdoor retailer". Not a customer, and never called a demo or made up.
- No number that is not in the *Result* columns of [06](06-testing.md#3-battle-test) or behind a link.
- Nothing about prices or certificates.
- Until the release is out, the post stays unpublished on `develop`. Pages go live from `main`.

Parts: `ArticleHero` with `moving`, `ArticleSideRail`, `ArticleJsonLd` (with the questions), `RelatedCasePosts`, as in `data-masking-leak-test`.

## 4. The animations

The realistic steel look of the website, made by the same kit: three.js scenes built on `components/poster/factory.ts` and `tin-scene.ts`, lit by reflections, photographed picture by picture in a browser and packed as a looping WebP by the renderer in `apps/marketing/scripts/covers`. How the look works is in [MOTION_GRAPHICS.md](../../../apps/studio/MOTION_GRAPHICS.md).

**The world: an engraver's bench beside a washing line.** A scan is the wash: useful, regular, and it takes off everything that is only glued on. No film or post has used it (safes, rails, suitcases, a crane, a tower and a hall are taken).

| # | Loop | Seconds | The one idea | Text in the picture |
| --- | --- | --- | --- | --- |
| L1, hero | Two steel tins ride through a washer. Water and steam. The paper label comes off and floats away. On the other tin, an engraved brass plate comes out shining | 8 | what is engraved survives the wash | FINANCE, on both |
| L2 | Brass plates slide into a gauge. FINANCE clicks in. FIN. and FINANZ do not fit and drop into a tray. **The line does not stop** | 7 | fixed values, and a mistake stops nothing | the three words |
| L3 | A stamp comes down and prints SALES in ink beside the engraved FINANCE. Steam. The engraving is untouched, the ink stays small beside it | 6 | the person counts, the scan is still heard | two words |
| L4 | A magnet crosses a yard of fifty tins. Only those with the same plate rise | 8 | one tag finds them all | none |

- **L2, L3 and L4 stand in section 3**, each beside the part it explains. L1 is the hero and the picture of the post.
- **Loops without a visible cut:** the last picture is the first one. Every picture is worked out from its number alone.
- **Language:** department names differ, so L1 to L3 are rendered per language from one list of words, as the covers are. L4 once.
- **Size:** 960 × 540 at 12 pictures a second, under 1 MB each, a still for people who switched off motion and for link previews (1200 × 630).
- **Water is the risk.** It is the one thing the kit has never drawn. Plan B: a curtain of steam and rolling brushes, which needs soft sprites and cylinders only.
- **Two rough looks of L1 first** (one with water, one with brushes), as stills with the light and the camera set. A person chooses before anything is rendered in full.
- Loops below the hero start loading when they come near the screen.
- New scene file: `components/poster/wash-scene.ts`, so that the website can use it later. Each loop has a line of text for people who cannot see it.

Check on a phone, in WebKit and Chrome, and with motion switched off. Look at every loop three times in a row: the eye finds the cut on the second round.

## 5. Documentation

In `apps/documentation/docs`, all languages:

| Page | Change |
| --- | --- |
| `detectors/custom-detectors/tag.mdx` | rewritten: kinds, form, notebooks, warnings. Its address stays |
| new guide "Use tags" | create, set, many at once, filter, map, protect; "tag or term?" |
| `sources/custom-connectors/index.mdx` and `reference.mdx` | typed values, `column_tags`, a wrong tag only warns |
| `sources/augmentation/index.mdx` and `reference.mdx` | `column=`, warnings in the preview |
| `sources/cross-source.mdx` | `ctx.tag()` keeps what is right |
| `detectors/custom-detectors/code.mdx` | the mention of tags |
| Pages on Data Products, access and MCP | Keywords, rights, three new tools |

Where the guide goes in the menu is decided with the map of the documentation at hand, not here.
