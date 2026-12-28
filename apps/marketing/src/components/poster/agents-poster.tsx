import * as React from "react";

import { getHome } from "@site/src/content/home";
import type { Locale } from "@site/src/lib/locale";
import { withLocalePrefix } from "@site/src/lib/locale";
import { useTable } from "@site/src/lib/on-the-line";
import type { Card } from "@site/src/components/poster/agent-scene";
import { Band, BandHead, TextLink } from "@site/src/components/poster/band";
import { useScene } from "@site/src/components/poster/hooks";

const HOLD_MS = 5000;
const OWN = 2;

/**
 * AI at work, as one robot with a name tag. Claude and ChatGPT ask on
 * somebody's behalf and get that person's view; your own agent also decides,
 * as far as you let it. The table is the one from the production line.
 */
export function AgentsPoster({ locale }: { locale: Locale }) {
  const copy = getHome(locale).agents;
  const chain = getHome(locale).chain;
  const table = chain.tables[useTable()] ?? chain.tables[0];
  const [who, setWho] = React.useState(0);
  const [turn, setTurn] = React.useState(0);
  const [may, setMay] = React.useState(true);
  const [auto, setAuto] = React.useState(true);

  const deck = React.useMemo(() => {
    const name = table?.name ?? "";
    const personal = table?.columns.filter((column) => column.found).length;
    const { asks } = copy;
    const cards: Card[][] = [
      [
        {
          ask: asks.metric,
          answer: asks.metricAnswer,
          note: asks.metricNote,
          kind: "ok",
        },
        {
          ask: asks.summary(name),
          answer: asks.summaryAnswer,
          note: asks.summaryNote,
          kind: "ok",
        },
        {
          ask: asks.who(name),
          answer: asks.whoAnswer,
          note: asks.whoNote,
          kind: "hidden",
        },
      ],
      [
        {
          ask: asks.export(name),
          answer: asks.exportAnswer,
          note: asks.exportNote,
          kind: "hidden",
        },
        {
          ask: asks.count(name),
          answer: copy.sensitive(personal ?? 0, table?.columns.length ?? 0),
          note: asks.countNote,
          kind: "ok",
        },
      ],
      [
        {
          ask: asks.request(name),
          answer: may ? asks.requestAnswer : asks.requestHeld,
          note: may ? asks.requestNote : asks.requestHeldNote,
          kind: may ? "ok" : "you",
        },
        {
          ask: asks.clear(name),
          answer: asks.clearAnswer,
          note: asks.clearNote,
          kind: "you",
        },
        {
          ask: asks.scan,
          answer: may ? asks.scanAnswer : asks.requestHeld,
          note: may ? asks.scanNote : asks.scanHeldNote,
          kind: may ? "ok" : "you",
        },
      ],
    ];
    return cards;
  }, [copy, table, may]);

  const cards = deck[who] ?? [];
  const card = cards[turn % Math.max(1, cards.length)];
  const name = copy.who[who]?.name ?? "";

  const { box, canvas, scene, visible, still } = useScene((node, calm) =>
    import("@site/src/components/poster/agent-scene").then(({ createAgent }) =>
      createAgent(
        node,
        {
          name,
          card: card ?? { ask: "", answer: "", note: "", kind: "ok" },
        },
        {
          still: calm,
          aside: () => window.matchMedia("(min-width: 1000px)").matches,
        },
      ),
    ),
  );

  React.useEffect(() => scene?.name(name), [scene, name]);
  const shown = React.useRef(card);
  React.useEffect(() => {
    if (!card || shown.current === card) return;
    shown.current = card;
    scene?.play(card);
  }, [scene, card]);

  // Everything this one can show, then on to the next.
  React.useEffect(() => {
    if (!visible || still || !scene) return;
    const id = window.setTimeout(() => {
      if (turn + 1 < cards.length || !auto) return setTurn(turn + 1);
      setTurn(0);
      // On a phone the long third answer would push the page about.
      const wide = window.matchMedia("(min-width: 1000px)").matches;
      setWho((who + 1) % (wide ? copy.who.length : OWN));
    }, HOLD_MS);
    return () => window.clearTimeout(id);
  }, [visible, still, scene, turn, cards.length, auto, who, copy, card]);

  return (
    <Band id="ai" titleId="agents-title" tone="accent" className="ag">
      <div className="ag-in">
        <div className="ag-talk">
          <BandHead id="agents-title" title={copy.title} lede={copy.lede} />
          <ul aria-label={copy.label} className="ag-who">
            {copy.who.map((item, index) => (
              <li key={item.name} data-at={index === who ? "" : undefined}>
                <button
                  type="button"
                  aria-expanded={index === who}
                  onClick={() => {
                    setAuto(false);
                    setWho(index);
                    setTurn(0);
                  }}
                >
                  {item.name}
                </button>
                <div className="ag-say">
                  <div>
                    <p>{item.say}</p>
                    {index === OWN ? (
                      <>
                        <blockquote aria-label={copy.promptLabel}>
                          {copy.prompt}
                        </blockquote>
                        <button
                          type="button"
                          role="switch"
                          aria-checked={may}
                          aria-label={copy.switchLabel}
                          className="ag-switch"
                          onClick={() => {
                            setAuto(false);
                            setTurn(0);
                            setMay((was) => !was);
                          }}
                        >
                          <i aria-hidden="true" />
                          {may ? copy.on : copy.off}
                        </button>
                      </>
                    ) : null}
                  </div>
                </div>
              </li>
            ))}
          </ul>
        </div>

        <div ref={box} className="ag-scene">
          <canvas
            key={String(still)}
            ref={canvas}
            role="img"
            aria-label={copy.sceneLabel}
            style={{ opacity: scene ? 1 : 0 }}
          />
          <p className="sr-only" aria-live={auto ? "off" : "polite"}>
            {card ? `${card.ask} ${card.answer}. ${card.note}` : ""}
          </p>
        </div>
      </div>

      <dl className="ag-facts">
        {copy.facts.map((fact) => (
          <div key={fact.title}>
            <dt>{fact.title}</dt>
            <dd>{fact.say}</dd>
          </div>
        ))}
      </dl>
      <TextLink
        href={`${withLocalePrefix(locale, "/automated-data-governance")}/`}
      >
        {copy.link}
      </TextLink>
    </Band>
  );
}
