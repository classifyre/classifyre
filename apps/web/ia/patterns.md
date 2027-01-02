# Patterns

Which layout to use, and what goes where inside it. Paths are in `components/` unless they start with `ui/` (`packages/ui/src/components`).

## Page types

| Type         | From top to bottom                                                                                        |
| ------------ | --------------------------------------------------------------------------------------------------------- |
| **overview** | heading · scope and period · summary cards · what waits on you                                            |
| **list**     | heading and its one main button · summary, if it helps to choose · search and filters · the list · paging |
| **record**   | back · name, status and facts that identify it · actions · tabs, Overview first                           |
| **form**     | back · heading that says what is created or edited · steps or sections · save and cancel                  |
| **canvas**   | a slim bar with the name and tools · the canvas, a screen tall · drawers for details                      |
| **tool**     | a slim heading · the workspace, as tall as the screen                                                     |
| **settings** | heading and save state · tabs · one card per topic                                                        |
| **redirect** | nothing: an old or shorter address that forwards                                                          |

## Forms with steps

- **All steps are on one page**, one below the other. The step list only scrolls to them; there is no "Next", and nothing is hidden behind a step.
- **The list stands to the right of the steps, from top to bottom**, and stays in view (`VerticalStepperNav`).
- **Only on a phone** (below `md`) is it a strip across the top (`HorizontalStepperNav`).
- Both come from `components/stepper-nav.tsx`. Do not draw a stepper of your own.
- A choice that decides what the form is, like how a Data Product is built, comes before the steps and is not one of them. The ways stand in a list, one picture beside it shows the chosen one, and a button goes on. A way somebody cannot take stays in the list and says what is missing.

## Headings

- One `h1` per page, through `PageHeading` or `PageTitle` (`page-title.tsx`). Never style an `h1` by hand.
- **A page's name** is uppercase. **A record's name** takes `record` and is shown as written.
- On a record page the heading is the record's name, not its kind. "Asset Details" tells nobody which asset.
- Below it: `SectionHeading` for a list on the page, `CardTitle` or `panelHeadingClass` for a card. Do not skip a level.
- Exceptions with their own size: the workspace directory and its categories, `/docs`, and the slim bars of the query page, Explore and the incident board.
- A record page calls `useEntityDocumentTitle(name)`, which names the browser tab and the last crumb. Never pass it detected content.

## Tab, section, drawer, dialog or page

| Use                      | When                                                                                                |
| ------------------------ | --------------------------------------------------------------------------------------------------- |
| **Tab**                  | sides of one record that are read one at a time. Two to seven, short nouns, always `urlParam="tab"` |
| **Section**              | parts that are read together, or compared                                                           |
| **Accordion or details** | rarely needed extras. Never hide an error or something required                                     |
| **Drawer**               | look at one item without losing the list or canvas                                                  |
| **Dialog**               | one short decision, or a form of a few fields                                                       |
| **Page**                 | anything worth a link, or longer than a dialog                                                      |

**Order of tabs on a record:** Overview · what belongs only to this object (ports, notebook, matches) · Findings · Governance or Access · Assets · Connections · Data · Activity · Settings. Leave out what does not apply.

## Lists

- Build on `data-table-parts.tsx` and `data-table-footer.tsx`. Columns follow the object's fields in `objects.md`.
- Filters, search and the page live in the address, so a filtered list can be shared (`lib/url-filters.ts`). A new filter or order starts on page one. The toolbar follows `asset-filter-bar.tsx`.
- A count anywhere links to the list with the same filter.
- A list page with two or three views shows them as cards that are tabs (`tab-card.tsx`): name, count, one line of detail. Assets and Sources do. A switch between views keeps filters that mean the same in both.
- A record that only makes sense inside another (a scan in its source) opens inside it: the owner's header and tabs stay, its list is the open tab, and the breadcrumb runs owner › list › record.
- Beside other lists on a record, a list prefixes its filters in the address (`scan_status`), so that they do not end up in the next tab.
- A list inside a record is held to that record: its filter is applied, not offered (`lockedFilters`, `lockedSourceId`).
- Row actions come last. More than two go in a menu.

## Drawing tables

Whatever builds a table is drawn on the same canvas (`visual-schema/visual-schema-workspace.tsx`): query, Data Product, workflow. Catalog on the left, tables and links in the middle, result columns on the right.

- One canvas has one result. Several results are several tabs above it.
- **Ask AI** stands in the bar of the canvas. It finds tables, links them and sets the columns, always as a proposal with Apply. A page has one chat in view: beside a canvas it is the one of the canvas.
- What people wrote themselves is never overwritten, neither by the canvas nor by the chat.
- On a tab without a canvas (Metrics) **Ask AI** stands in the toolbar of the list and floats over the page. On the page of one item (a metric) it stands in the header and fills the form. It is the same conversation in both places.
- The chat works out what it proposes before anybody sees it, shows the result with the proposal, and writes to the draft only. Only people who may edit are offered it.
- Tables that are finished are drawn without a catalog and without a result: "Tables and keys" of a Data Product (`data-products/metrics/tables-canvas.tsx`) uses the same table boxes and lines, and the details stand beside them. On a phone only the details are shown.
- The **Model** view of the glossary (`glossary/model/`) draws business objects with the same boxes: a property is a row, and the line to another object carries its verb ("is ordered by"). **List** says the same in sentences and is what a phone opens. Everything that can be drawn can also be done from the term page, without a mouse. More than 200 boxes are not drawn; the view asks for a scheme.

## A number somebody may not get

Whoever may not read a value gets no number made from it, and never a wrong one.

- The list says it before anybody clicks, in the words of "for you" (`metrics/metric-words.tsx`). Nothing is left out of the list without a word.
- The reason names the column and the table, but only those the person may know about, and says what to do next.
- What cannot be chosen stays in the list and says why: "no link leads there", "not with your access".
- A number about some rows only says so beside the number.

## Keep files in

Whatever keeps files (results of a workflow, uploaded files) asks for storage the same way: `storage/storage-picker.tsx` with its state in `use-storage-choice.ts`.

- Storage is a source and a part of it, not a setting of the installation: a bucket (S3), a database (PostgreSQL) or a catalog (Databricks). Uploaded files take S3 only. "This server" is offered where it exists (all-in-one image).
- Ask only when something will be kept: once a workflow has an output, beside uploaded files. Never for what stores nothing.
- A place counts once it was tested, writing included. The main button of the form runs the test if nobody did.
- No S3 source yet: say why one is needed and open "Add an S3 source" in a new tab, so that nothing typed is lost.

## Setting a tag

> **Planned:** [PRD TAG](../../../docs/prd/tags/03-web.md#5-the-tags-card). Not in the app yet.

Wherever something can have tags (asset, column, Data Product, link), they look and work the same: the parts in `components/tags/`.

- **A card on the page, edited in place.** No drawer. A dialog only where many things get a tag at once, and for JSON.
- One field per kind of value, the same in the card, the form, the filter and the dialog.
- Only tags that fit the place and the person are offered. The others are listed with the reason.
- What a person set is never replaced silently. Setting many at once counts those first, and leaves them alone unless asked.
- Removing can be undone. Removing a tag that masks data asks first, and says what becomes readable.

## Importing a file

Every import asks and answers the same way: `files/file-import-dialog.tsx` with `lib/file-import.ts`.

- Two steps. **Check** says what would happen and writes nothing; **import** does it. Whatever arrives is a draft where the object has one, and the button says so: "Import as draft".
- The report says for each part: new, changed, the same, stays as it is, has to be rewritten or not taken over, with the reason. What needs somebody comes first.
- What the file cannot say is asked for in the report, such as which table is meant. An import never adds a source or a table by itself.
- What is there already stays unless somebody chooses otherwise.
- A file that cannot be read says why and what to do about it, with the name of the file. A file that belongs elsewhere says where.

## Actions and buttons

- In an editor the tabs and the save, test and run buttons stay at the top while the page scrolls (`workflow-page.tsx`).
- One main button per page, top right. A label is a verb and an object: "Run scan".
- Hide what someone may never do (`Can`, `useCan`). Disable what is only impossible right now, and say why.
- Text to paste elsewhere is a `CopyBlock` (`copy-block.tsx`): its label above, the copy button beside it, never below. A secret is shown in full while it can be copied.
- A file to take along is shown first: `files/file-preview.tsx`, with copy and download in the footer of the dialog. What the reader may not see is counted there, never named.
- Something that deletes is a destructive button behind an `AlertDialog` that names what is lost.

## Being told

- **The bell** (`notifications/follow-button.tsx`) stands first among the actions of a Data Product, asset, source and workflow. It says what is true now: Follow, Following or Muted, and one click changes it. Whoever has a part in the record is told from the start, so for them it starts as Following. Not on the results of a workflow: the workflow has it.
- **Which kinds, and app or email,** is chosen in one place: the Preferences tab of `/notifications`. It is each person's own, so it is never in Settings.
- A new kind of notification gets its name in `notifications.kinds`, a few words and one sentence.

## Status, priority and other badges

- Status: `ToneBadge` or the object's own badge, with a tone from `lib/status-tone.ts`. One map per object.
- Priority: `SeverityBadge`; a bare colour comes from `findingSeverityColor`. Never write a colour in a screen.
- Colour never stands alone: a word or an icon says the same.

## Nothing there, loading, failed

- **Empty:** `EmptyState` says what will appear here and offers the step that fills it. "Nothing yet" and "nothing matches your filter" are two different messages.
- **Loading:** `Skeleton` in the shape of what comes.
- **Failed:** say what failed and offer a retry (`load-failed.tsx`). Never show it as empty.
- **Switched off:** `FeatureOffNotice`, with a link to the switch.
- **No right to see it:** say so. Do not show it as empty.

## Going back

- Breadcrumbs show where a page is; `lib/breadcrumbs.ts` works them out. A crumb only links to a page that exists.
- "Back" returns to where the person came from, and falls back to the list. In a workspace: `DetailBackButton`, or `useGoBack` when the link carries `returnTo`. Outside: `useReturnTarget`.
