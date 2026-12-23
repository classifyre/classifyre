import * as React from "react";

import { isQueryableSourceType } from "@workspace/schemas/queryable-sources";
import { SourceIcon } from "@workspace/ui/components/source-icon";

import { getPosters } from "@site/src/content/posters";
import type { Locale } from "@site/src/lib/locale";
import { DemoPanel } from "@site/src/components/poster/demo-panel";
import { picture } from "@site/src/components/poster/logo-image";

/** Families of systems riding past the scanner, each with its own logo. */
export function DrumsPoster({ locale }: { locale: Locale }) {
  const copy = getPosters(locale).drums;
  const logos = React.useRef<HTMLDivElement | null>(null);

  return (
    <>
      <div ref={logos} hidden>
        {copy.families.map((family) => (
          <div key={family.name}>
            {family.drums.map((drum) => (
              <SourceIcon key={drum.type} source={drum.type} />
            ))}
          </div>
        ))}
      </div>
      <DemoPanel
        wide
        label={copy.label}
        sceneLabel={copy.sceneLabel}
        items={copy.families.map((family) => ({
          name: family.name,
          say: <p>{family.say}</p>,
        }))}
        create={async (canvas, options) => {
          const [{ createDrums }, families] = await Promise.all([
            import("@site/src/components/poster/drums-scene"),
            Promise.all(
              copy.families.map(async (family, f) => ({
                drums: await Promise.all(
                  family.drums.map(async (drum, d) => {
                    const svg =
                      logos.current?.children[f]?.children[d]?.querySelector(
                        "svg",
                      );
                    if (!svg) throw new Error(`no logo for ${drum.type}`);
                    return {
                      name: drum.name,
                      sql: isQueryableSourceType(drum.type),
                      logo: await picture(svg),
                    };
                  }),
                ),
              })),
            ),
          ]);
          return createDrums(
            canvas,
            { families, scan: copy.scan, sql: copy.sql },
            options,
          );
        }}
      />
    </>
  );
}
