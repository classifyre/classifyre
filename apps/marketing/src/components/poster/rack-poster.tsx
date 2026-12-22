import { getPosters } from "@site/src/content/posters";
import type { Locale } from "@site/src/lib/locale";
import { TextLink } from "@site/src/components/poster/band";
import { DemoPanel } from "@site/src/components/poster/demo-panel";

/** From the alert to the report, with the feature behind each step. */
export function RackPoster({
  locale,
  points,
  linkLabel,
}: {
  locale: Locale;
  points: readonly { title: string; body: string; href: string }[];
  linkLabel: string;
}) {
  const copy = getPosters(locale).rack;
  return (
    <DemoPanel
      label={copy.label}
      sceneLabel={copy.sceneLabel}
      items={points.map((point, index) => ({
        name: copy.steps[index] ?? point.title,
        say: (
          <>
            <p>
              <b>{point.title}.</b> {point.body}
            </p>
            <TextLink href={point.href}>{linkLabel}</TextLink>
          </>
        ),
      }))}
      create={(canvas, options) =>
        import("@site/src/components/poster/rack-scene").then(
          ({ createRack }) => createRack(canvas, copy, options),
        )
      }
    />
  );
}
