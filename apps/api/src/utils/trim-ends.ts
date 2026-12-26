/**
 * Trims the characters `one` matches off the end of a text, or off both ends.
 * `one` is a pattern for a single character, without the `g` flag.
 *
 * In place of `text.replace(/_+$/, '')`: that starts over at every `_`, so a
 * long run of them in the middle of a text takes quadratic time (100,000
 * characters: seconds in which the API answers nobody).
 */
export function trimEndOf(text: string, one: RegExp): string {
  // A query parameter given twice arrives as a list, whatever the type says.
  if (typeof text !== 'string')
    throw new TypeError('Only a text can be trimmed');
  let end = text.length;
  while (end > 0 && one.test(text[end - 1])) end -= 1;
  return text.slice(0, end);
}

export function trimBothOf(text: string, one: RegExp): string {
  const kept = trimEndOf(text, one);
  let start = 0;
  while (start < kept.length && one.test(kept[start])) start += 1;
  return kept.slice(start);
}
