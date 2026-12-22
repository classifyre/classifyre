import * as React from "react";
import { Pause, Play } from "lucide-react";

import { SourceIcon } from "@workspace/ui/components/source-icon";

import { getHome } from "@site/src/content/home";
import { getLandingCopy } from "@site/src/content/landing";
import type { Locale } from "@site/src/lib/locale";
import { setTable, useTable } from "@site/src/lib/on-the-line";
import { lineTables } from "@site/src/lib/tables";
import { BandHead, Choices } from "@site/src/components/poster/band";
import { useScene } from "@site/src/components/poster/hooks";
import { picture } from "@site/src/components/poster/logo-image";

/** The first station has little to read; the others also show their work. */
const HOLD_MS = [2400, 4400, 4600, 4400, 4400];

/**
 * One table on its way from the source to the people who use it, then the
 * next one. The line runs by itself until somebody takes over; every station
 * and every table is a button. The words of all stations are in the page.
 */
export function ChainPoster({ locale }: { locale: Locale }) {
  const copy = getHome(locale).chain;
  const table = useTable();
  const logos = React.useRef<HTMLDivElement | null>(null);
  const [at, setAt] = React.useState(0);
  const [playing, setPlaying] = React.useState(true);
  // Laps only ever count up: the belt does not run backwards for a new table.
  const [lap, setLap] = React.useState(0);
  const count = copy.tables.length;
  if (lap % count !== table) {
    setLap(lap + ((((table - lap) % count) + count) % count));
  }

  const { box, canvas, scene, visible, still } = useScene((node, calm) =>
    Promise.all([
      import("@site/src/components/poster/line-scene"),
      Promise.all(
        Array.from(logos.current?.children ?? []).map(async (holder) => {
          const svg = holder.querySelector("svg");
          return [
            holder.getAttribute("data-type") ?? "",
            svg ? await picture(svg) : null,
          ] as const;
        }),
      ),
    ]).then(([{ createLine }, drawn]) =>
      createLine(
        node,
        {
          ...lineTables(locale),
          machines: copy.machines,
          seal: getLandingCopy(locale).tin.seal,
          screens: copy.screens,
          question: copy.question,
          logos: Object.fromEntries(
            drawn.flatMap(([type, logo]) => (logo ? [[type, logo]] : [])),
          ),
        },
        { still: calm, lap, station: at },
      ),
    ),
  );
  const auto = playing && !still && visible && scene !== null;
  const hold = HOLD_MS[at] ?? 4000;

  React.useEffect(() => scene?.go(lap, at), [scene, lap, at]);

  React.useEffect(() => {
    if (!auto) return;
    const id = window.setTimeout(() => {
      if (at < copy.stations.length - 1) return setAt(at + 1);
      setAt(0);
      setTable((table + 1) % count);
    }, hold);
    return () => window.clearTimeout(id);
  }, [auto, at, table, count, hold, copy]);

  return (
    <section
      id="how-it-works"
      aria-labelledby="chain-title"
      data-tone="ink"
      className="cl-bleed pb ch"
      data-auto={auto ? "" : undefined}
      style={{ "--hold": `${hold}ms` } as React.CSSProperties}
    >
      <div className="pb-in ch-head">
        <BandHead id="chain-title" title={copy.title} />
        <div className="ch-tables">
          <Choices
            label={copy.tablesLabel}
            items={copy.tables.map((item, id) => ({
              id,
              name: item.name,
              icon: <SourceIcon source={item.type} />,
            }))}
            value={table}
            onChange={(next) => {
              setTable(next);
              setAt(0);
            }}
          />
          {still ? null : (
            <button
              type="button"
              className="ch-play"
              onClick={() => setPlaying((was) => !was)}
            >
              {playing ? (
                <Pause aria-hidden="true" fill="currentColor" />
              ) : (
                <Play aria-hidden="true" fill="currentColor" />
              )}
              {playing ? copy.pause : copy.play}
            </button>
          )}
        </div>
      </div>

      <div ref={logos} hidden>
        {[...copy.tables, ...copy.others].map((item) => (
          <span key={item.name} data-type={item.type}>
            <SourceIcon source={item.type} />
          </span>
        ))}
      </div>
      <div ref={box} className="ch-scene">
        <canvas
          key={String(still)}
          ref={canvas}
          role="img"
          aria-label={copy.sceneLabel}
          style={{ opacity: scene ? 1 : 0 }}
        />
      </div>

      <div className="pb-in">
        <div className="ch-rail">
          <div role="group" aria-label={copy.label} className="ch-stops">
            {copy.stations.map((station, index) => (
              <button
                key={station.name}
                type="button"
                aria-pressed={index === at}
                onClick={() => {
                  setPlaying(false);
                  setAt(index);
                }}
              >
                <span>{station.name}</span>
              </button>
            ))}
          </div>
          <ul className="ch-spans">
            {copy.spans.map((span) => (
              <li
                key={span.name}
                style={{ gridColumn: `${span.from} / ${span.to + 1}` }}
                data-on={at + 1 >= span.from ? "" : undefined}
              >
                {span.name}
              </li>
            ))}
          </ul>
        </div>

        <div className="ch-talk">
          {copy.stations.map((station, index) => (
            <div
              key={station.name}
              className="ch-say"
              data-off={index === at ? undefined : ""}
            >
              <h3>{station.title}</h3>
              <p>{station.say}</p>
              <ul>
                {station.facts.map((fact) => (
                  <li key={fact}>{fact}</li>
                ))}
              </ul>
            </div>
          ))}
        </div>
      </div>
    </section>
  );
}
