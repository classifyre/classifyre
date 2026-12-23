# Translations

Checks and tools for every translated text in the web app, the API and the
marketing site. Dev only: nothing here is shipped.

| File | What it is |
|---|---|
| `src/languages.ts` | The languages. `live: true` means complete, and checked strictly. |
| `glossary.json` | The agreed word per language, words never to use, names never translated. |
| `style/<lang>.md` | How each language addresses people, and its tone. |
| `locks/` | A short hash of the English text each translation was made from. |

## You changed an English text

The test fails until every language has caught up:

```bash
bun run i18n sync                            # drops removed keys, lists what is new or outdated
bun run i18n pack --lang es --out <dir>      # writes work files: NNN.json
# write the answers next to them as NNN.out.json: {"<id>": "<translation>"}
bun run i18n check <dir>
bun run i18n apply <dir>                     # puts them on the right line; refuses what breaks a rule
```

If a translation is still right after a small English edit, say so:
`bun run i18n confirm --lang es <key>`.

Do not add keys to a language file by hand; `apply` keeps them on the same line
as in `en.json`.

## What fails the test

- a key that is missing, extra, or on another line than in `en.json`
- a lost or changed `{{placeholder}}`, tag or line break
- an English text that changed after it was translated
- a glossary term worded differently in a short text, or a banned word anywhere
- the wrong form of address
- a text that is still English

Where a rule does not fit one text, add its key to `exceptions` in
`glossary.json` with the reason. A word that is the same in both languages goes
into `identical`.

## Adding a language

Add it to `src/languages.ts` with `live: false`. `tests/language-lists.test.ts`
then names every program that has its own list. Translate, and set `live: true`
once `bun run i18n status --lang <lang>` is clean.
