import { flatten, serialize, type Json } from "../src/catalogs.ts";

export { hashText, type Json, type Lock } from "../src/catalogs.ts";

/** The line of every text, read off the file itself (texts must be unique). */
export function linesOfFile(tree: Json): [string, number][] {
  const lines = serialize(tree).split("\n");
  return [...flatten(tree)].map(([key, text]) => [
    key,
    lines.findIndex((line) => line.includes(JSON.stringify(text))) + 1,
  ]);
}
