import { getPosters } from "@site/src/content/posters";
import { sampleHash } from "@site/src/content/sample-data";
import type { Locale } from "@site/src/lib/locale";
import { DemoPanel } from "@site/src/components/poster/demo-panel";

/**
 * Four CRMs, and which records are one customer: the hashed mask gives equal
 * addresses equal codes. As in the product, upper and lower case do not count.
 */
export function SamePerson({ locale }: { locale: Locale }) {
  const copy = getPosters(locale).same;
  const records = copy.records.map((record) => ({
    ...record,
    code: sampleHash(record.email.toLowerCase()),
  }));

  return (
    <DemoPanel
      label={copy.label}
      sceneLabel={copy.sceneLabel}
      items={copy.views.map((view) => ({
        name: view.name,
        say: <p>{view.say}</p>,
      }))}
      create={(canvas, options) =>
        import("@site/src/components/poster/match-scene").then(
          ({ createMatch }) =>
            createMatch(canvas, { records, same: copy.yes }, options),
        )
      }
      holdMs={4400}
      note={copy.note}
    />
  );
}
