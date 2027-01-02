# 03 · Web

Part of [PRD TAG](README.md). Phases 3, 4 and 5. The rules of [apps/web/ia](../../../apps/web/ia/README.md) apply. No new drawer and no new menu entry.

## 1. Where tags live

| Place | What is there |
| --- | --- |
| **Detectors & tags** (`/detectors`) | all tags, beside custom detectors |
| `/detectors/new?type=tag` | create a tag |
| `/detectors/[id]` | one tag: what it is and where it is used |
| Asset, Overview | the Tags card |
| Asset, Governance, columns table | tags of columns |
| Data Product, Overview | the same Tags card |
| Explore canvas, details of a link | tags of a link |
| Lists of assets, map | filter, colours, many at once |

## 2. The list

```text
 DETECTORS & TAGS                                   [New tag] [New detector]
 Detectors find something in the data. Tags record what you know about it.

 [ All 14 ] [ Detectors 9 ] [ Tags 5 ]      Search…      Status ▾

 Name              Type                 Status    Sources / Used on     Updated
 Department        Tag · One choice     Active    212 assets, 48 Data…  2 Jan
 Customer data     Tag · Label  🛡       Active    31 columns            2 Jan
 IBAN with spaces  Regex                Active    4 sources             28 Dec
```

- The switch is kept in the address (`?type=tag`). The page remembers its place too, which closes [IA-31](../../../apps/web/ia/gaps.md) for this list.
- "Used on" is a link to the tag page, tab *Used on*.
- 🛡 stands for a tooltip and a word for screen readers: "Masks columns as personal data".
- Type names go through `detector-type-badge.tsx`.
- **No tags yet:** "Tags record facts that no scan can find: who owns a table, how long to keep it, what was checked. Create the first one." with the button *New tag*.

Two buttons at the top bend the rule "one main button per page". *New detector* stays the main one; *New tag* is the outlined one. On the *Tags* view they swap.

## 3. Create a tag

### First: what kind?

A list with one picture beside it, as for building a Data Product (`data-products/create/build-kind-chooser.tsx`).

```text
 NEW TAG
 What should it record?

 (•) One choice          Department: Finance, HR, Sales      ┌──────────────────────┐
 ( ) Several choices     Regions: Austria, Germany           │  Department          │
 ( ) Just a label        Reviewed                            │   ┌────────────────┐ │
 ( ) Business value      Email, period, currency, country    │   │ Finance      ▾ │ │
 ( ) Basic value         Text, number, date, yes/no          │   └────────────────┘ │
 ( ) Pattern             Cost center CC-1200                 │  on orders, invoices │
 ( ) JSON                A retention rule with several parts └──────────────────────┘

 Does it need an agreed meaning, not a value? Use a term of the glossary.  [Continue]
```

The picture shows how the chosen kind looks on an asset. On a phone it stands below the list. The choice is kept in the address (`&kind=choice`).

### Then: the form

All steps on one page, the list of steps on the right (`VerticalStepperNav`).

```text
 NEW TAG · ONE CHOICE                                [change]

 1  BASICS                                                          1 Basics
    Name         Department                                         2 Choices
    Meaning      The team that answers for this data                3 Where
    Key          department            used in notebooks            4 Who and effect
                                                                    5 Try it
 2  CHOICES
    ⠿  Finance     finance     Ledger, invoices, tax        ✕
    ⠿  HR          hr                                       ✕
    + Add choice      Paste a list

 3  WHERE CAN IT BE SET?
    [x] Assets   [x] Columns   [x] Data Products   [ ] Links between assets

 4  WHO AND EFFECT
    Who may set it      (•) Everyone who may tag   ( ) Only owners and stewards
    Protect the data    Off ▾       Off · Confidential · Personal · Sensitive · Secret
    Report a finding    [ ] when a scan sets it

 5  TRY IT
    Department  [ Finance ▾ ]     ✓ fits
    In a notebook:  asset.tag("department", "finance")      [copy]

                                                  [Cancel] [Create tag]
```

What step 2 is called and holds depends on the kind:

| Kind | Step 2 |
| --- | --- |
| Just a label | no step 2; the form has four steps |
| One or several choices | **Choices**: label, key, description, order, switched off. "Paste a list" takes one per line, or two columns from a spreadsheet |
| Business value | **Type**: email address, web address, phone number, country, currency, language, percentage, period. Each with an example |
| Basic value | **Type and limits** |
| Pattern | **Pattern**: the expression in the editor of the regex detector, one example that has to match. Ready-made ones: cost center, project number, ticket number |
| JSON | **Shape**: JSON Schema in the editor, an example that has to fit, and "Make the schema from my example" |

Details:

- The **key** is made from the name until somebody edits it.
- **Protect the data** appears with phase 6. It uses `detector-column-sensitivity.tsx`. Choosing a level switches *Who may set it* to *Only owners and stewards*, says so, and lets people change it back. Below it: "Columns with this tag are masked for everyone without the right to read them in clear."
- **Everyone who can see the asset sees this value** stands below *Try it*, for every kind except a label.
- *Try it* uses the same field and the same check as every other screen.
- Errors stand beside their field. *Create tag* scrolls to the first one.
- Editing uses the same form. The kind is shown, not offered. If a change makes values no longer fit, the save button opens a question: "12 values will be marked as no longer allowed. They stay until somebody changes them." with a link to them.

**Parts:** `tag-detector-editor.tsx` is rewritten; `detector-creator-form.tsx` sends `type=tag` to the new page; `choice-tiles.tsx`, `stepper-nav.tsx`, the regex editor and the JSON editor are used as they are.

## 4. The tag page

```text
 ← DETECTORS & TAGS
 Department                       Tag · One choice   Active      [Edit] [⋯]
 The team that answers for this data · key department · set by everyone who may tag

 [ Overview ] [ Used on 264 ] [ Activity ]

 VALUES
 Finance      ████████████████████  118
 Retail       ███████████           61
 Logistics    ██████                33
 No longer allowed: Purchasing  4   → show them
```

- A bar is a link to the list of assets with this tag and value.
- **Used on** has four parts, as a switch: Assets · Columns · Data Products · Links. Assets is the normal `AssetsTable`, held to this tag (`lockedFilters`). The others are short tables: place, value, who set it, when.
- Columns and links that are gone stand at the end, with *Move* and *Remove*.
- **Findings** is a tab only if the tag creates them.
- The heading becomes a real `h1`, which closes [IA-12](../../../apps/web/ia/gaps.md).
- **⋯**: switch off, delete. The question before deleting: "Department is set on 212 assets, 4 columns and 48 Data Products. Deleting it removes it from all of them."

## 5. The Tags card

On the Overview of an asset, above its metadata. The same component stands on a Data Product.

```text
 TAGS                                                        + Add tag
 Department       Finance                 Ines Moser, 2 Jan      ✎  ✕
                  Scan says: Retail       from Weather           use this
 Keep for         10 years                from a scan            ✎  ✕
 Retention rule   {3 parts}  show         Ines Moser, 2 Jan      ✎  ✕
 Customer data    on 4 columns            → columns
 Cost center      CC-900  No longer allowed   Jan Hofer, 3 Nov   ✎  ✕
```

- **+ Add tag** opens one line in the card: pick a tag, then its field, then Enter. Only tags that may be set here and by this person are offered; the others are listed below the line with the reason.
- **✎** turns the value into its field, in place. **✕** removes it, with *Undo* in the message. Only a protecting tag asks first, and says what becomes readable.
- **Scan says** is a second, quiet line. *Use this* removes the value of the person, so that the scan's counts again.
- A tag that a person removed while a scan still says it: "Department · removed by Ines Moser · Scan says: Retail · use this".
- Somebody changed it meanwhile: the field shows the new value and its author, and keeps what was typed.
- **No tags:** one line, "No tags yet", and the button. Without the right to tag: the line only.
- The card never moves while it loads (`Skeleton` with three lines).

A field per kind, `TagValueField`, is used by the card, the form, the bulk dialog and the filter:

| Kind | Field |
| --- | --- |
| Label | nothing to fill in |
| Choices | select, with search from ten on; several: checkboxes |
| Email, web address, phone, pattern | text field with the example as a hint |
| Country, currency, language | select with search, names in the language of the reader |
| Period | number and days / months / years |
| Number, percentage, date, yes/no | the field of that type |
| JSON | editor in a dialog, checked while typing |

## 6. Columns

- The columns table on the Governance tab gets a **Tags** column with chips (`governance/columns-card.tsx`).
- Tags are edited in the dialog of the column that is there already, in the same lines as on the card.
- Several columns can be selected and tagged together, as their classification can be set today.
- Where a tag decides the classification, the chip says so: "Personal, from the tag Customer data".
- Columns that are gone and had tags: one line under the table.

## 7. Data Products

- The Tags card stands on the Overview, for everyone who sees the product. Who may edit the product may edit them.
- The old free text `tags` gets the label **Keywords** everywhere: form, storefront, filter. The field, the API name and the export as `tags` in ODPS stay.
- Typed tags are exported in `customProperties` of ODPS and ODCS, by key.

## 8. Links

- Selecting a link on the canvas opens its details, as today. They get a section **Tags**, in the same lines as the card.
- A link with tags carries a small mark on its line. Its tooltip lists them.
- The Connections tab of an asset lists the tags beside each link, so that nobody needs the canvas or a mouse.

## 9. Many at once

`AssetsTable` gets checkboxes, built like those of `findings-table.tsx`. They appear only for people who may do something with them, and in no list that is part of another record.

```text
 ☑ 50 selected   Select all 1,284 that match      [Add tag] [Remove tag]   ✕
```

```text
 ADD A TAG TO 1,284 ASSETS
 Tag       Department ▾
 Value     Finance ▾

 1,190 get it · 82 have it already · 12 have another value set by a person
 [ ] Replace those 12 too
 3 assets are left out: you may not tag them.

                                        [Cancel] [Add to 1,190 assets]
```

- The numbers come from a dry run and update when the tag or the value changes.
- A value that a person set is never replaced unless the box is ticked.
- "All that match" sends the filter, not the ids. The result says how many were really changed, which may differ if a scan ran meanwhile.
- Over 20,000 the dialog says so and asks for a narrower filter.

## 10. Filter and map

See [04](04-protection-and-explore.md). On the screen: a *Tags* button in `AssetFilterBar` opens a list with search; a tag unfolds to its values with their numbers. Chosen ones stand as chips beside the other filters: `Department: Finance, HR ✕`. The map gets *Colour by: Tags*.

## 11. Words

| English | Means | Not |
| --- | --- | --- |
| **Tag** | a fact about an asset, column, Data Product or link, with a fixed kind of value | label, attribute, property, classification |
| **Value** | what a tag says in one place | – |
| **Choice** | one of the allowed values | option, enum, allowed value |
| **Keywords** | free words on a Data Product, for search | tags |
| **No longer allowed** | a value the tag does not accept any more | invalid, deprecated |
| **Scan says** | what a notebook set where a person set something else | conflict, override |

To agree on in every language before phase 3, in `packages/i18n/glossary.json`. Proposal:

| | de | es | it | fr | sv | pl |
| --- | --- | --- | --- | --- | --- | --- |
| Tag | Tag | etiqueta | tag | tag | tagg | tag |
| Choice | Auswahlwert | opción | opzione | choix | val | opcja |
| Keywords | Stichwörter | palabras clave | parole chiave | mots-clés | nyckelord | słowa kluczowe |
| Detectors & tags | Detektoren & Tags | Detectores y etiquetas | Rilevatori e tag | Détecteurs et tags | Detektorer och taggar | Detektory i tagi |

The words for *detector* are checked against the glossary when the texts are written; where they differ, the glossary counts. "Tag" in German is also "day", so a German text never starts a sentence with it alone.

The meaning of *Term* in `vocabulary.md` stays: a term is not a tag.

## 12. Phone, keyboard, screen reader

- Kind list, form and card work at 375 px. The list of steps becomes the strip at the top. Bulk selection is left out on a phone.
- Everything works with the keyboard: choices are moved with buttons as well as by dragging.
- Chips say "Department: Finance", never the colour alone.
- Every control that the P0 test needs has a `data-testid` ([06 §1](06-testing.md#1-the-p0-test)).

## 13. What it means for the information architecture

| | |
| --- | --- |
| **Renamed** | sidebar and page *Custom Detectors* → *Detectors & tags*; *Tags* of a Data Product → *Keywords* |
| **Added** | the object *Tag*; the pattern *Setting a tag*; a section *Tags* on assets, products and links; the tab *Used on* |
| **Not added** | no menu entry, no drawer, no page of its own |
| **Bends** | two buttons at the top of one list (§2) |
| **Closes** | IA-38 (the state today); IA-12; IA-31 for the list of detectors |
| **Opens** | a gap to log in phase 3: a tag and a detector share one list although they are different things. If tags grow, they may want a place of their own |
