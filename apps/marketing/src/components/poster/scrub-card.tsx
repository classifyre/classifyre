import { getPosters } from "@site/src/content/posters";
import type { Locale } from "@site/src/lib/locale";
import { DemoPanel } from "@site/src/components/poster/demo-panel";

/** A support case as typed, and as read under the "identifiers removed" mask. */
export function ScrubCard({ locale }: { locale: Locale }) {
  const copy = getPosters(locale).scrub;
  const text = (masked: boolean) =>
    copy.parts
      .map((part) =>
        typeof part === "string" ? part : masked ? `[${part.tag}]` : part.value,
      )
      .join("");

  return (
    <DemoPanel
      label={copy.label}
      sceneLabel={copy.sceneLabel}
      items={copy.views.map((view, index) => ({
        name: view.name,
        say: (
          <>
            <p>{view.say}</p>
            <p className="sr-only">
              {copy.field}: {text(index === 1)}
            </p>
          </>
        ),
      }))}
      create={(canvas, options) =>
        import("@site/src/components/poster/case-text-scene").then(
          ({ createCaseText }) => createCaseText(canvas, copy, options),
        )
      }
    />
  );
}
