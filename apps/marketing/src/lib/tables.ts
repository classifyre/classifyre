import { getLandingCopy } from "@site/src/content/landing";
import { getHome } from "@site/src/content/home";
import type { Locale } from "@site/src/lib/locale";
import type { LineTable } from "@site/src/components/poster/line-scene";
import type { TinSide } from "@site/src/components/poster/tin-scene";

type Table = Omit<
  ReturnType<typeof getHome>["chain"]["tables"][number],
  "access"
>;

const contract = "ODCS v3.2";
const metrics = "Ossie";

/** A table's label after each station of the line. */
export function lineTables(locale: Locale): {
  tables: LineTable[];
  others: LineTable[];
} {
  const copy = getHome(locale).chain;
  const make = (table: Table): LineTable => ({
    name: table.name,
    source: table.source,
    type: table.type,
    labels: [
      table.columns.map(({ key }) => ({ key, value: "?" })),
      table.columns.map(({ key, found }) =>
        found
          ? { key, value: found, mark: "ok" }
          : { key, value: copy.nothing },
      ),
      table.columns.map(({ key, found, seen }) =>
        found ? { key, value: seen, mark: "stop" } : { key, value: seen },
      ),
      [
        { key: copy.owner, value: table.owner },
        { key: copy.contract, value: contract },
      ],
    ].map((rows, index) => ({ title: copy.titles[index] ?? "", rows })),
  });
  return { tables: copy.tables.map(make), others: copy.others.map(make) };
}

/** The four sides of a finished tin. Two of them depend on the table. */
export function tinSides(locale: Locale, index: number): TinSide[] {
  const chain = getHome(locale).chain;
  const table = chain.tables[index] ?? chain.tables[0];
  const sides = getLandingCopy(locale).tin.sides;
  return sides.map((side, n) => ({
    title: side.choose,
    rows: !table
      ? side.rows
      : n === 0
        ? table.columns.map(({ key, seen, found }) => ({
            key,
            value: seen,
            ...(found ? { mark: "stop" } : {}),
          }))
        : n === 1
          ? [
              { key: chain.owner, value: table.owner },
              { key: chain.contract, value: contract },
              { key: chain.metrics, value: metrics },
            ]
          : n === 2
            ? table.access
            : side.rows,
  }));
}
