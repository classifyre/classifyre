/** Markdown as the words a reader sees, for places with room for one line or two. */
export function plainText(markdown: string | undefined): string {
  return (markdown ?? "")
    .replace(/^[ \t]*\|[ \t:|-]*-{3}[ \t:|-]*$/gm, "")
    .replace(/^[ \t]*\|[ \t]*|[ \t]*\|[ \t]*$/gm, "")
    .replace(/[ \t]*\|[ \t]*/g, " · ")
    .replace(/\[([^\]]*)\]\([^)]*\)/g, "$1")
    .replace(/^ {0,3}(#{1,6}|[-*+]|\d+\.|>)[ \t]+/gm, "")
    .replace(/[*`~]+|(?<!\w)_+|_+(?!\w)/g, "");
}
