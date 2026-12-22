import * as React from "react";

import type { GantryCopy } from "@site/src/content/gantry";
import { BrandMark } from "@site/src/components/poster/brand-mark";
import { DemoPanel } from "@site/src/components/poster/demo-panel";
import { logoOf } from "@site/src/components/poster/logo-image";

/** The tools a page compares, at work on the same five systems. */
export function GantryPoster({ copy }: { copy: GantryCopy }) {
  const logos = React.useRef<HTMLDivElement | null>(null);
  const ids = [
    ...new Set([
      ...copy.systems.map(({ id }) => id),
      ...copy.tools.flatMap(({ marks }) => marks),
    ]),
  ];
  return (
    <>
      <div ref={logos} hidden>
        {ids.map((id) => (
          <span key={id}>
            <BrandMark id={id} />
          </span>
        ))}
      </div>
      <DemoPanel
        wide
        label={copy.label}
        sceneLabel={copy.sceneLabel}
        holdMs={4600}
        items={copy.tools.map((tool) => ({
          name: tool.short ?? tool.name,
          icon: (
            <span className="bm-row">
              {tool.marks.map((id) => (
                <BrandMark key={id} id={id} />
              ))}
            </span>
          ),
          say: <p>{tool.say}</p>,
        }))}
        create={async (canvas, options) => {
          const [{ createGantry }, drawn] = await Promise.all([
            import("@site/src/components/poster/gantry-scene"),
            Promise.all(
              Array.from(logos.current?.children ?? []).map((holder) =>
                logoOf(holder),
              ),
            ),
          ]);
          const logo = (id: string) => {
            const found = drawn[ids.indexOf(id)];
            if (!found) throw new Error(`no logo for ${id}`);
            return found;
          };
          return createGantry(
            canvas,
            {
              systems: copy.systems.map(({ id, name }) => ({
                name,
                logo: logo(id),
              })),
              tools: copy.tools.map(({ name, marks, reach }) => ({
                name,
                logos: marks.map(logo),
                ours: marks.includes("classifyre"),
                reach,
              })),
            },
            options,
          );
        }}
      />
    </>
  );
}
