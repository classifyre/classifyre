import * as React from "react";

import { getHome } from "@site/src/content/home";
import { sampleHash } from "@site/src/content/sample-data";
import type { Locale } from "@site/src/lib/locale";
import { withLocalePrefix } from "@site/src/lib/locale";
import { Band, BandHead, TextLink } from "@site/src/components/poster/band";
import { useScene } from "@site/src/components/poster/hooks";

const HOLD_MS = 5600;

/** Three problems, each solved in front of you, and the comparisons. */
export function CasesPoster({ locale }: { locale: Locale }) {
  const copy = getHome(locale).cases;
  const [at, setAt] = React.useState(0);
  const [auto, setAuto] = React.useState(true);
  const { box, canvas, scene, visible, still } = useScene((node, calm) =>
    import("@site/src/components/poster/cases-scene").then(({ createCases }) =>
      createCases(
        node,
        {
          ...copy.scene,
          crms: [copy.scene.crms[0] ?? "", copy.scene.crms[1] ?? ""],
          emails: [copy.scene.emails[0] ?? "", copy.scene.emails[1] ?? ""],
          code: sampleHash("emma@example.com"),
        },
        { still: calm, index: at },
      ),
    ),
  );

  React.useEffect(() => scene?.show(at), [scene, at]);

  React.useEffect(() => {
    if (!auto || !visible || still || !scene) return;
    const id = window.setTimeout(
      () => setAt((at + 1) % copy.items.length),
      HOLD_MS,
    );
    return () => window.clearTimeout(id);
  }, [auto, visible, still, scene, at, copy]);

  return (
    <Band titleId="cases-title" className="cs">
      <BandHead id="cases-title" title={copy.title} />
      <div ref={box} className="cs-scene">
        <canvas
          key={String(still)}
          ref={canvas}
          role="img"
          aria-label={copy.sceneLabel}
          style={{ opacity: scene ? 1 : 0 }}
        />
      </div>
      <ul className="cs-items" aria-label={copy.label}>
        {copy.items.map((item, index) => (
          <li key={item.href} data-at={index === at ? "" : undefined}>
            <h3>
              <button
                type="button"
                aria-pressed={index === at}
                onClick={() => {
                  setAuto(false);
                  setAt(index);
                }}
              >
                {item.name}
              </button>
            </h3>
            <p>{item.say}</p>
            <TextLink href={`${withLocalePrefix(locale, item.href)}/`}>
              {item.link}
            </TextLink>
          </li>
        ))}
      </ul>
      <div className="cs-compare">
        <h3 className="pb-h3">{copy.compare}</h3>
        <ul>
          {copy.tools.map((tool) => (
            <li key={tool.href}>
              <a href={`${withLocalePrefix(locale, tool.href)}/`}>
                {tool.name}
              </a>
            </li>
          ))}
        </ul>
      </div>
    </Band>
  );
}
