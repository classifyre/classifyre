/** Text with `names` in backticks, split so the names can show as code. */
export function splitTicks(text: string): { code: boolean; text: string }[] {
  const parts: { code: boolean; text: string }[] = [];
  const pattern = /`([^`]+)`/g;
  let last = 0;
  for (const match of text.matchAll(pattern)) {
    const start = match.index ?? 0;
    if (start > last)
      parts.push({ code: false, text: text.slice(last, start) });
    parts.push({ code: true, text: match[1] ?? "" });
    last = start + match[0].length;
  }
  if (last < text.length) parts.push({ code: false, text: text.slice(last) });
  return parts;
}
