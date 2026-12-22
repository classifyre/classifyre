import { getPosters } from "@site/src/content/posters";
import { sampleRows } from "@site/src/content/sample-data";
import type { Locale } from "@site/src/lib/locale";
import { DemoPanel } from "@site/src/components/poster/demo-panel";

/** One table in a steel cabinet, opened with the key cards of four groups. */
export function AccessBoard({ locale }: { locale: Locale }) {
  const copy = getPosters(locale).access;
  const rows = sampleRows(locale);
  const groups = copy.groups.map((group) => ({
    name: group.name,
    masked: group.masked,
    rows: rows.map(
      (row) =>
        group.cities === "all" ||
        (group.cities as readonly string[]).includes(row.city),
    ),
  }));

  return (
    <DemoPanel
      label={copy.label}
      sceneLabel={copy.sceneLabel}
      items={copy.groups.map((group, index) => ({
        name: group.name,
        say: (
          <p>
            <b>
              {copy.count(
                groups[index]?.rows.filter(Boolean).length ?? 0,
                rows.length,
              )}
            </b>{" "}
            {group.say}
          </p>
        ),
      }))}
      create={(canvas, options) =>
        import("@site/src/components/poster/access-scene").then(
          ({ createAccess }) =>
            createAccess(canvas, { table: copy.table, rows, groups }, options),
        )
      }
    />
  );
}
