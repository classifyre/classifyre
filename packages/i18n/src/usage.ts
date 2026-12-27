import fs from "node:fs";
import path from "node:path";

import { CATALOGS, REPO, type CatalogId } from "./catalogs.ts";

/**
 * Where each text is used, so a translator can tell the button "Open" from
 * the state "Open". Keys built at run time are found by their fixed start.
 */
export type Usage = (key: string) => string[];

const CODE = /\.(tsx?|mjs)$/;
const SKIP = /(\.spec\.|\.test\.|node_modules|[/\\]i18n[/\\]|[/\\]i18n-data[/\\])/;

function* codeFiles(dir: string): Generator<string> {
  for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
    const full = path.join(dir, entry.name);
    if (SKIP.test(full)) continue;
    if (entry.isDirectory()) yield* codeFiles(full);
    else if (CODE.test(entry.name)) yield full;
  }
}

/** The line itself, with the element around it when the line is only the text. */
function snippet(lines: string[], index: number): string {
  const line = (lines[index] ?? "").trim();
  if (!/^[{(]?t\(|^["'`]|^\{?$/.test(line)) return line.slice(0, 130);
  for (let i = index - 1; i >= Math.max(0, index - 6); i -= 1) {
    const before = (lines[i] ?? "").trim();
    if (/<\w|[:=(]\s*$|\w+:/.test(before)) return `${before} ${line}`.slice(0, 150);
  }
  return line.slice(0, 130);
}

export function usageIndex(id: CatalogId): Usage {
  const exact = new Map<string, string[]>();
  const starts = new Map<string, string[]>();
  const add = (map: Map<string, string[]>, key: string, where: string) => {
    const list = map.get(key);
    if (!list) map.set(key, [where]);
    else if (list.length < 3) list.push(where);
  };
  for (const root of CATALOGS[id].code) {
    for (const file of codeFiles(path.join(REPO, root))) {
      const lines = fs.readFileSync(file, "utf8").split("\n");
      const name = path.relative(path.join(REPO, root), file);
      lines.forEach((line, index) => {
        for (const m of line.matchAll(/["'`]([A-Za-z]\w*(?:\.\w+)+)["'`]/g))
          add(exact, m[1]!, `${name}: ${snippet(lines, index)}`);
        for (const m of line.matchAll(/`([A-Za-z]\w*(?:\.\w+)*\.)\$\{/g))
          add(starts, m[1]!, `${name}: ${snippet(lines, index)}`);
      });
    }
  }
  return (key) => {
    const found = exact.get(key);
    if (found) return found.slice(0, 2);
    const parts = key.split(".");
    for (let i = parts.length - 1; i > 0; i -= 1) {
      const start = parts.slice(0, i).join(".");
      const hit = starts.get(`${start}.`) ?? (i > 1 ? exact.get(start) : undefined);
      if (hit) return hit.slice(0, 1);
    }
    return [];
  };
}
