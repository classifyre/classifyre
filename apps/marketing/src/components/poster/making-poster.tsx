import { getHome } from "@site/src/content/home";
import { getLandingCopy } from "@site/src/content/landing";
import { getPosters } from "@site/src/content/posters";
import type { Locale } from "@site/src/lib/locale";
import { tinSides } from "@site/src/lib/tables";
import { DemoPanel } from "@site/src/components/poster/demo-panel";

/** The life of a Data Product, happening to one tin. */
export function MakingPoster({
  locale,
  steps,
}: {
  locale: Locale;
  steps: readonly { title: string; body: string }[];
}) {
  const copy = getPosters(locale).making;
  const { chain } = getHome(locale);
  const [inside, vouches] = tinSides(locale, 0);

  return (
    <DemoPanel
      wide
      label={copy.label}
      sceneLabel={copy.sceneLabel}
      items={steps.map((step) => ({
        name: step.title,
        say: <p>{step.body}</p>,
      }))}
      create={(canvas, options) =>
        import("@site/src/components/poster/making-scene").then(
          ({ createMaking }) => {
            if (!inside || !vouches) throw new Error("no label");
            return createMaking(
              canvas,
              {
                name: chain.tables[0]?.name ?? "",
                proposal: copy.proposal,
                tables: copy.tables,
                agreed: copy.agreed,
                sides: [inside, vouches],
                seal: getLandingCopy(locale).tin.seal,
                screens: chain.screens,
                question: chain.question,
                versions: copy.versions,
              },
              options,
            );
          },
        )
      }
      holdMs={4800}
    />
  );
}
