# How every translation reads

Write what a native product designer would have written for this screen. The
English text tells you what to say, not how to say it.

- **Look at where the text is used** (`at` in the work file). "Open" is a
  button, a state or a filter. "Clear" empties a field, resets a filter or
  means "not masked".
- **Use the words in `glossary.json`.** They are what local data people say.
  Where the list keeps an English word, keep it: a forced translation is worse
  than a loanword everyone uses. The other way round, do not leave ordinary
  words in English.
- **Short labels stay short.** Buttons, tabs, table heads and badges have about
  as much room as the English text. Drop articles before you shorten words.
- **One sentence may become two, or change its order.** Never copy English
  word order, noun chains or dashes that your language would not use.
- **No machine phrases.** If you would not say it to a colleague, rewrite it.
- **Same meaning, nothing added.** Warnings, limits and what happens to data
  must be exact. Do not soften "cannot be undone".
- **Leave alone:** `{{placeholders}}`, tags, code, SQL, file paths, keyboard
  keys, product names, and capitals inside them.
- **Placeholders hold names or numbers you cannot see.** Avoid articles and
  endings that depend on them: write "Source: {{name}}", not "the {{name}}".
- Keep `…`, `·` and the end punctuation as in English unless your language's
  rule differs.
