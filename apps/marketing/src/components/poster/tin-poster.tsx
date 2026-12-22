import * as React from "react";
import { Check } from "lucide-react";

import { getLandingCopy } from "@site/src/content/landing";
import { getHome } from "@site/src/content/home";
import { getPosters } from "@site/src/content/posters";
import type { Locale } from "@site/src/lib/locale";
import { withLocalePrefix } from "@site/src/lib/locale";
import { setTable, useTable } from "@site/src/lib/on-the-line";
import { docs, routes } from "@site/src/lib/site";
import { tinSides } from "@site/src/lib/tables";
import {
  useOnScreen,
  useReducedMotion,
} from "@site/src/components/poster/hooks";
import { Choices, Fold } from "@site/src/components/poster/band";
import { PaperFyre } from "@site/src/components/poster/paper-fyre";
import { SlabButton } from "@site/src/components/poster/slab-button";
import type { Tin } from "@site/src/components/poster/tin-scene";

/**
 * Data Products, as a tin you can turn. Four questions, four sides of the
 * label. The server renders a still of the tin; three.js loads only when the
 * section comes near, and if it cannot, the still and the words remain.
 */
export function TinPoster({
  locale,
  hero,
}: {
  locale: Locale;
  /** On the Data Products page the tin is the opening, with its own words. */
  hero?: {
    crumbs: React.ReactNode;
    title: string;
    lede: string;
    actions: React.ReactNode;
    more: React.ReactNode;
  };
}) {
  const copy = getLandingCopy(locale).tin;
  const store = getLandingCopy(locale).spotlight;
  const chain = getHome(locale).chain;
  // The tin holds the table that is on the production line above.
  const table = useTable();
  const sides = React.useMemo(() => tinSides(locale, table), [locale, table]);
  const label = React.useMemo(
    () => ({
      name: chain.tables[table]?.name ?? "",
      seal: copy.seal,
      sides,
    }),
    [chain, copy, sides, table],
  );
  const printed = React.useRef(label);
  const latest = React.useRef(label);
  latest.current = label;
  const stage = React.useRef<HTMLDivElement | null>(null);
  const canvas = React.useRef<HTMLCanvasElement | null>(null);
  const tin = React.useRef<Tin | null>(null);
  const [side, setSide] = React.useState(0);
  const [stale, setStale] = React.useState(false);
  const [ready, setReady] = React.useState(false);
  const [failed, setFailed] = React.useState(false);
  const near = useOnScreen(stage, "700px");
  const visible = useOnScreen(stage);
  const still = useReducedMotion();
  const [wanted, setWanted] = React.useState(false);

  React.useEffect(() => {
    if (near) setWanted(true);
  }, [near]);

  React.useEffect(() => {
    if (!wanted) return;
    printed.current = latest.current;
    let gone = false;
    let made: Tin | null = null;
    import("@site/src/components/poster/tin-scene")
      .then(({ createTin }) => {
        if (gone || !canvas.current) return null;
        return createTin(canvas.current, printed.current, {
          still,
          onSide: setSide,
        });
      })
      .then((next) => {
        if (!next) return;
        if (gone) return next.dispose();
        made = next;
        tin.current = next;
        setReady(true);
      })
      // The still stays, and the chosen side is written out beside it.
      .catch(() => !gone && setFailed(true));
    return () => {
      gone = true;
      tin.current = null;
      setReady(false);
      made?.dispose();
    };
  }, [wanted, still, copy]);

  React.useEffect(() => tin.current?.run(visible), [visible, ready]);
  React.useEffect(() => {
    if (!ready || printed.current === label) return;
    printed.current = label;
    tin.current?.relabel(label);
  }, [label, ready]);
  // It falls in once, as if it came off the line. Whoever was here before the
  // scene had loaded has seen the tin standing, and it stays standing.
  const arrived = useOnScreen(stage, "-25% 0px");
  const [fall, setFall] = React.useState<"" | "up" | "down">("");
  React.useEffect(() => {
    if (hero || still || !ready) return;
    if (!arrived) setFall((was) => was || "up");
    else setFall((was) => (was === "up" ? "down" : was));
  }, [ready, arrived, hero, still]);
  React.useEffect(() => tin.current?.show(side), [side, ready]);
  React.useEffect(() => tin.current?.seal(!stale), [stale, ready]);

  const current = copy.sides[side] ?? copy.sides[0];

  return (
    <section
      id="data-products"
      aria-labelledby="tin-title"
      className={hero ? "cl-bleed pb po-tin tp-hero" : "cl-bleed pb po-tin"}
    >
      <div className="po-tin-in">
        <div className="po-tin-head">
          {hero ? (
            <>
              {hero.crumbs}
              <h1 id="tin-title" className="po-h2" lang={locale}>
                {hero.title}
              </h1>
            </>
          ) : (
            <h2 id="tin-title" className="po-h2">
              {copy.title}
            </h2>
          )}
          <p className="po-lede">{hero ? hero.lede : copy.lede}</p>
        </div>

        <div ref={stage} className="po-tin-stage">
          <PaperFyre
            pose="lean-in"
            alt={copy.fyreAlt}
            glance={0.8}
            className="po-tin-fyre"
          />
          <div className="po-tin-can" data-fall={fall || undefined}>
            <img
              src={`/marketing/poster/tin-${locale}.webp`}
              alt=""
              width={900}
              height={1125}
              loading={hero ? "eager" : "lazy"}
              decoding="async"
              style={{ opacity: ready ? 0 : 1 }}
            />
            <canvas
              key={String(still)}
              ref={canvas}
              role="img"
              aria-label={copy.canvasLabel}
              style={{ opacity: ready ? 1 : 0 }}
            />
          </div>
          <p className="po-tin-hint" aria-hidden="true">
            {ready ? copy.hint : "\u00a0"}
          </p>
        </div>

        <div className="po-tin-talk">
          {hero ? null : (
            <Choices
              label={chain.tablesLabel}
              items={chain.tables.map((item, id) => ({ id, name: item.name }))}
              value={table}
              onChange={setTable}
            />
          )}
          <ul className="po-sides">
            {copy.sides.map((item, index) => (
              <li key={item.choose}>
                <button
                  type="button"
                  aria-pressed={index === side}
                  onClick={() => setSide(index)}
                >
                  {item.choose}
                </button>
                {/* Every answer is in the page; the chosen one is on show. */}
                <div
                  className="po-side-say"
                  data-off={index === side ? undefined : ""}
                >
                  <p>{index === 1 && stale ? copy.staleSay : item.say}</p>
                  <dl className={failed ? "po-rows" : "sr-only"}>
                    {sides[index]?.rows.map((row) => (
                      <div key={row.key}>
                        <dt>{row.key}</dt>
                        <dd>{row.value}</dd>
                      </div>
                    ))}
                  </dl>
                  {index === 1 && ready ? (
                    <button
                      type="button"
                      className="po-stale"
                      onClick={() => setStale((was) => !was)}
                    >
                      {stale ? copy.fresh : copy.stale}
                    </button>
                  ) : null}
                </div>
              </li>
            ))}
          </ul>
          <p className="sr-only" aria-live="polite">
            {ready ? current?.choose : ""}
          </p>
          {hero ? (
            hero.actions
          ) : (
            <div className="po-actions">
              <SlabButton
                href={`${withLocalePrefix(locale, routes.dataProducts)}/`}
                tone="accent"
              >
                {store.ctaPrimary}
              </SlabButton>
              <SlabButton href={docs.dataProducts} tone="line" external>
                {store.ctaDocs}
              </SlabButton>
            </div>
          )}
        </div>
      </div>

      <div className="pb-in">
        <Fold
          label={hero ? getPosters(locale).longer : copy.more}
          className="po-more"
        >
          {hero ? (
            hero.more
          ) : (
            <>
              <div>
                <p>{store.lede}</p>
                <ul className="pb-ticks">
                  {store.points.map((point) => (
                    <li key={point}>
                      <Check aria-hidden="true" strokeWidth={4} />
                      {point}
                    </li>
                  ))}
                </ul>
              </div>
              <img
                src="/marketing/data-products/storefront-overview.webp"
                alt={store.imageAlt}
                loading="lazy"
                decoding="async"
              />
            </>
          )}
        </Fold>
      </div>
    </section>
  );
}
