import {
  resultTypeFits,
  type VisualQuerySpec,
} from "@workspace/schemas/visual-query";
import { linkResultColumn, resultRows } from "./result-spec";

/**
 * Finds what feeds the result rows nothing feeds yet, among the columns of
 * the tables on the canvas: by name, by glossary term, or by a near name. One
 * clear candidate is linked; several are offered as a choice; a row it never
 * links again once it is linked.
 */

export interface LinkTarget {
  tableId: string;
  column: string;
}

export interface ResultLinkPlan {
  linked: { name: string; target: LinkTarget }[];
  choices: { name: string; options: LinkTarget[] }[];
  unmatched: string[];
}

/** A catalog whose columns may name the glossary term they stand for. */
export interface LinkCatalog {
  sources?: ReadonlyArray<{
    tables: ReadonlyArray<{
      assetId: string;
      sqlName: string;
      columns: ReadonlyArray<{
        name: string;
        type?: string | null;
        term?: { id: string } | null;
      }>;
    }>;
  }>;
}

const AFFIXES = ["id", "name", "key", "code", "eur", "usd", "amount", "amt", "count"];

/** A name without case and separators: `Order_Total` and `order total` agree. */
export function normaliseName(name: string): string {
  return name.toLowerCase().replace(/[\s_\-.]+/g, "");
}

/** A name and what it is without one common affix or a plural `s`. */
function nearForms(name: string): Set<string> {
  const base = normaliseName(name);
  const forms = new Set([base]);
  for (const affix of AFFIXES) {
    if (base.length > affix.length + 1) {
      if (base.endsWith(affix)) forms.add(base.slice(0, -affix.length));
      if (base.startsWith(affix)) forms.add(base.slice(affix.length));
    }
  }
  if (base.length > 3 && base.endsWith("s")) forms.add(base.slice(0, -1));
  return forms;
}

function near(a: string, b: string): boolean {
  const forms = nearForms(b);
  return [...nearForms(a)].some((form) => forms.has(form));
}

export function planResultLinks(
  spec: VisualQuerySpec,
  catalog: LinkCatalog | null,
): ResultLinkPlan {
  const plan: ResultLinkPlan = { linked: [], choices: [], unmatched: [] };
  const rows = resultRows(spec, catalog);
  const columnsOf = new Map(
    (catalog?.sources ?? []).flatMap((s) => s.tables.map((t) => [t.assetId, t.columns])),
  );
  const key = (t: LinkTarget) => `${t.tableId}\u0000${t.column}`;
  const taken = new Set(
    rows.flatMap((row) =>
      row.declared && row.source.kind === "column" ? [key(row.source)] : [],
    ),
  );

  for (const row of rows) {
    if (row.source.kind !== "none") continue;
    const strong: LinkTarget[] = [];
    const weak: LinkTarget[] = [];
    const examples = (row.examples ?? []).map(normaliseName);
    for (const table of spec.tables) {
      for (const column of columnsOf.get(table.assetId) ?? []) {
        const target = { tableId: table.id, column: column.name };
        if (taken.has(key(target))) continue;
        if (!resultTypeFits(row.type, column.type)) continue;
        if (
          normaliseName(column.name) === normaliseName(row.name) ||
          (row.term && column.term?.id === row.term.id)
        ) {
          strong.push(target);
        } else if (
          near(row.name, column.name) ||
          examples.includes(normaliseName(column.name))
        ) {
          weak.push(target);
        }
      }
    }
    const best = strong.length ? strong : weak;
    if (best.length === 1) {
      plan.linked.push({ name: row.name, target: best[0]! });
      taken.add(key(best[0]!));
    } else if (best.length > 1) {
      plan.choices.push({ name: row.name, options: best });
    } else {
      plan.unmatched.push(row.name);
    }
  }
  return plan;
}

export function applyResultLinks(
  spec: VisualQuerySpec,
  linked: ResultLinkPlan["linked"],
): VisualQuerySpec {
  return linked.reduce(
    (next, { name, target }) => linkResultColumn(next, name, target),
    spec,
  );
}
