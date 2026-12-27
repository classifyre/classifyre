# classifyre.com

The website explains the app, so it follows the information architecture of the app. This applies to every page, post, picture text and menu entry.

- **Use the words of the app.** [vocabulary.md](../web/ia/vocabulary.md) decides them in English, [glossary.json](../../packages/i18n/glossary.json) in every other language. Watch, not inquiry; Priority, not severity; Scan for a source, Run for a workflow. `packages/i18n/tests/english.test.ts` fails on a replaced word.
- **Name objects, places and labels as they are.** Look them up in [objects.md](../web/ia/objects.md) and [map.md](../web/ia/map.md), and quote a label as the app shows it in that language (`apps/web/i18n/<language>.json`).
- **Describe what exists.** Check a claim against the app or its docs before you write it. A page about something that was renamed or replaced is updated, not left to the past.
- **Bring every language along.** English is the source: pages in `src/content/*.ts`, posts in `content/blog/`. A new or changed text is translated in the same change, see [packages/i18n](../../packages/i18n/README.md). Posts and long pages keep the same headings, components, pictures and links in every language.
- **When the app renames something,** its pages and posts change with it. Addresses stay as they are, so links keep working.
- **Check it:** `bun run --cwd packages/i18n test`, `bun run --cwd apps/marketing test`, and after a build `bun run --cwd apps/marketing check-build`.
- **Say what it means for the IA** when you are done: the words, labels or links that changed. "No IA impact" is a fine answer. What you notice but do not fix goes into [gaps.md](../web/ia/gaps.md).
