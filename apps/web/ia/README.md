# Information architecture of the web app

How the UI is organised, named and ordered. It covers `apps/web` only; `packages/ui` holds the building blocks and has no opinion about meaning. A decision about how something is **grouped, labelled, ordered, connected or found** belongs here.

| Read | When you |
| --- | --- |
| [objects.md](objects.md) | show an object anywhere: card, table, page, drawer, picker |
| [map.md](map.md) | add or move a page, menu entry or tab |
| [patterns.md](patterns.md) | lay out a page or choose between tab, drawer, dialog and card |
| [vocabulary.md](vocabulary.md) | write any label, title, button or message |
| [gaps.md](gaps.md) | look for what is known to be wrong, or find something wrong |

## For every UI change

1. **Name the object.** Find it in `objects.md`. A new one gets an entry before it gets a screen.
2. **Find its home.** Use "Where does it go?" in `map.md`. The sidebar is the last resort.
3. **Reuse the order and the words** from `objects.md` and `vocabulary.md`. To differ, change the file, not only the screen.
4. **Pick the pattern** from `patterns.md`.
5. **Bring every language along.** A new or changed text is translated in the same change, in the words of the glossary: [packages/i18n](../../../packages/i18n/README.md).
6. **Update these files in the same change**, and log what you noticed but did not fix in `gaps.md`.
7. **Say what it means for the IA** when you report the work: what moved, was named or was added, any rule it bends, and your advice. "No IA impact" is a fine answer.

`lib/ia-map.spec.ts` fails when `map.md` and the code disagree about pages, the sidebar or the settings tabs. `lib/route-titles.spec.ts` and `lib/breadcrumbs.spec.ts` check that every page has a tab title and crumbs that open.

## Rules

1. **Objects before pages.** Work out the object, its relations and its actions first; the screens follow.
2. **One object, one shape.** Its name, status and key fields come in the same order in every table, card and page.
3. **The user's words.** No internal names (`runner`, `harness`, `namespace`) and no menu split by team or by table.
4. **Browse and search.** A list has search, filters kept in the address, and a clear title. People land in the middle, so every page says where it is.
5. **Essentials first.** Show what someone needs to decide; put the rest behind a tab, a drawer or a details section.
6. **Labels that promise.** A label says what opens. Never "More", "Misc" or "Resources".
7. **Room to grow.** Design a list for thousands of rows and a menu for no new entries.
8. **One place per fact.** Labels live in `i18n/`, colours in `packages/ui/src/lib`, structure here. Link, do not copy.
9. **Structure before looks.** Agree on groups, names and order as text before drawing anything.
10. **Readable by machines.** Real headings, real links, one `h1`, an address for every view: people, screen readers and assistants use the same structure.

## Decisions that belong to a person

Renaming a product term, changing the sidebar or its groups, moving a settings tab, removing a page. Propose it in `gaps.md` with status `decide`, recommend one option, and ask.
