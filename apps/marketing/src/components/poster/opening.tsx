import * as React from "react";

import { SourceIcon } from "@workspace/ui/components/source-icon";

import { getLandingCopy } from "@site/src/content/landing";
import { sampleRows } from "@site/src/content/sample-data";
import { leagueWidth } from "@site/src/lib/league-gothic";
import type { Locale } from "@site/src/lib/locale";
import type { PaperPose } from "@site/src/components/poster/fyre-puppet";
import {
  useOnScreen,
  useReducedMotion,
} from "@site/src/components/poster/hooks";
import { PaperFyre } from "@site/src/components/poster/paper-fyre";
import { SlabValue } from "@site/src/components/poster/slab";

/**
 * The opening picture, on one screen: the headline's three sentences are the
 * heads of three panels, and each panel shows what its sentence says. Systems
 * where personal data is found; the Data Product it is packed into, guarded by
 * Mr. Fyre; and the tool it is read with. Choosing a reader changes the tool,
 * and the slabs drop or lift with that person's rights.
 *
 * The server renders the analyst's masked view, so the picture is complete
 * before any script runs. It then plays through the readers twice and rests;
 * the first tap ends that for good.
 */

const READERS = ["analyst", "finance", "agent"] as const;
type Reader = (typeof READERS)[number];

const HOLD_MS: Record<Reader, number> = {
  analyst: 3400,
  finance: 3600,
  agent: 4400,
};
const AUTO_STEPS = READERS.length * 2;

/** `find` is what the scan turns up there, if anything. */
const SOURCES = [
  { type: "POSTGRESQL", name: "PostgreSQL", find: "iban" },
  { type: "SNOWFLAKE", name: "Snowflake" },
  { type: "SALESFORCE", name: "Salesforce", find: "email" },
  { type: "DATABRICKS", name: "Databricks" },
  { type: "S3_COMPATIBLE_STORAGE", name: "S3" },
  { type: "CONFLUENCE", name: "Confluence", find: "secret" },
] as const;

export function Opening({ locale }: { locale: Locale }) {
  const copy = getLandingCopy(locale).opening;
  const box = React.useRef<HTMLDivElement | null>(null);
  const [reader, setReader] = React.useState<Reader>("analyst");
  const [moved, setMoved] = React.useState(false);
  const [auto, setAuto] = React.useState(true);
  const [steps, setSteps] = React.useState(0);
  const [pose, setPose] = React.useState<PaperPose>("guard");
  const visible = useOnScreen(box, "-25% 0px");
  const still = useReducedMotion();

  const read = React.useCallback((next: Reader) => {
    setMoved(true);
    setReader(next);
  }, []);

  React.useEffect(() => {
    if (!auto || !visible || still || steps >= AUTO_STEPS) return;
    const id = window.setTimeout(() => {
      read(
        READERS[(READERS.indexOf(reader) + 1) % READERS.length] ?? "analyst",
      );
      setSteps((n) => n + 1);
    }, HOLD_MS[reader]);
    return () => window.clearTimeout(id);
  }, [auto, visible, still, steps, reader, read]);

  // Mr. Fyre plays along. The agent startles him before he puts his hand up.
  React.useEffect(() => {
    if (reader === "analyst") return setPose("guard");
    if (reader === "finance") return setPose("present");
    if (still) return setPose("stop");
    setPose("surprised");
    const id = window.setTimeout(() => setPose("stop"), 900);
    return () => window.clearTimeout(id);
  }, [reader, still]);

  const widths = [copy.find.head, copy.govern.head, copy.use.head].map((head) =>
    leagueWidth(head.toUpperCase()),
  );
  const total = widths.reduce((sum, width) => sum + width, 0);

  return (
    <div
      ref={box}
      className="po-three"
      data-reader={reader}
      data-moved={moved ? "" : undefined}
      style={
        {
          "--em": total.toFixed(3),
          "--cols": widths
            .map(
              (w) => `calc(2 * var(--gutter) + ${w.toFixed(3)} * var(--unit))`,
            )
            .join(" "),
        } as React.CSSProperties
      }
    >
      <section className="po-panel po-find">
        <PanelHead head={copy.find.head} say={copy.find.say} />
        <ul className="po-scene po-systems" aria-label={copy.find.label}>
          {SOURCES.map((source, index) => (
            <li
              key={source.type}
              style={{ "--n": index } as React.CSSProperties}
              data-found={"find" in source ? "" : undefined}
            >
              <SourceIcon source={source.type} size="lg" />
              <span className="po-system-name">{source.name}</span>
              {"find" in source ? (
                <span className="po-flag">{copy.find.flags[source.find]}</span>
              ) : null}
            </li>
          ))}
        </ul>
      </section>

      <section className="po-panel po-govern">
        <PanelHead head={copy.govern.head} say={copy.govern.say} />
        <div className="po-scene po-guarded">
          <a href="#data-products" className="po-guarded-tin">
            <img
              src={`/marketing/poster/tin-owner-${locale}.webp`}
              alt={copy.govern.tinAlt}
              width={600}
              height={750}
              decoding="async"
            />
          </a>
          <PaperFyre
            pose={pose}
            alt={copy.govern.fyreAlt}
            glance={0.9}
            eager
            className="po-guarded-fyre"
          />
        </div>
      </section>

      <section className="po-panel po-use">
        <PanelHead head={copy.use.head} say={copy.use.say} />
        <div className="po-scene po-reading">
          <div role="group" aria-label={copy.use.label} className="po-tabs">
            {READERS.map((id) => (
              <button
                key={id}
                type="button"
                aria-pressed={reader === id}
                className="po-tab"
                onClick={() => {
                  setAuto(false);
                  read(id);
                }}
              >
                <b>{copy.use.readers[id].tool}</b>
                <span>{copy.use.readers[id].who}</span>
              </button>
            ))}
          </div>
          <Tool locale={locale} reader={reader} live={!auto} />
        </div>
      </section>
    </div>
  );
}

function PanelHead({ head, say }: { head: string; say: string }) {
  return (
    <div className="po-panel-head">
      <h2>{head}</h2>
      <p>{say}</p>
    </div>
  );
}

/** The tool on screen: the same three customers, asked for three ways. */
function Tool({
  locale,
  reader,
  live,
}: {
  locale: Locale;
  reader: Reader;
  /** Whether a change is the visitor's own, and worth announcing. */
  live: boolean;
}) {
  const copy = getLandingCopy(locale).opening.use;
  const all = sampleRows(locale);
  const rows = [all[3], all[0], all[1]].filter((row) => row !== undefined);
  const amounts = rows.map((row) => Number(row.total.replace(/\D/g, "")) / 100);
  const most = Math.max(...amounts);
  const masked = reader !== "finance";
  const name = Math.max(...rows.map((r) => leagueWidth(r.name.toUpperCase())));
  const iban = Math.max(...rows.map((r) => leagueWidth(r.iban)));

  return (
    <div className="po-tool" data-reader={reader}>
      {/* The three questions share one cell, so switching moves nothing. */}
      <div className="po-asks">
        {READERS.map((id) => (
          <div
            key={id}
            className="po-ask"
            data-kind={id}
            data-off={id === reader ? undefined : ""}
          >
            {id === "agent" ? <Agent /> : null}
            {id === "finance" ? (
              <pre>{copy.readers[id].ask}</pre>
            ) : (
              <p>{copy.readers[id].ask}</p>
            )}
          </div>
        ))}
      </div>

      <div className="po-view" aria-hidden="true">
        <div
          className="po-table"
          style={
            {
              "--name": `${name.toFixed(2)}em`,
              "--iban": `${iban.toFixed(2)}em`,
              "--wide": (name + iban + 4.4).toFixed(2),
            } as React.CSSProperties
          }
        >
          <div className="po-tr po-th">
            {copy.columns.map((column) => (
              <span key={column}>{column}</span>
            ))}
          </div>
          {rows.map((row, index) => (
            <div key={row.iban} className="po-tr">
              <SlabValue
                text={row.name.toUpperCase()}
                down={masked}
                delay={index * 70}
              />
              <SlabValue
                text={row.iban}
                keepLastFour
                down={masked}
                delay={index * 70 + 50}
              />
              <span className="po-amount">
                <i
                  style={{
                    width: `${(((amounts[index] ?? 0) / most) * 100).toFixed(1)}%`,
                  }}
                />
                {euros(locale, amounts[index] ?? 0)}
              </span>
            </div>
          ))}
        </div>
      </div>

      <p className="po-log" aria-live={live ? "polite" : "off"}>
        {copy.readers[reader].log}
      </p>
    </div>
  );
}

const EUROS: Record<Locale, { mark: string; before: string; after: string }> = {
  en: { mark: ",", before: "\u20ac", after: "" },
  de: { mark: ".", before: "", after: " \u20ac" },
  es: { mark: ".", before: "", after: " \u20ac" },
  it: { mark: ".", before: "", after: " \u20ac" },
  fr: { mark: "\u202f", before: "", after: "\u00a0\u20ac" },
  sv: { mark: "\u00a0", before: "", after: "\u00a0\u20ac" },
  pl: { mark: "\u00a0", before: "", after: "\u00a0\u20ac" },
};

/** Whole euros. Written out by hand, so server and browser always agree. */
function euros(locale: Locale, amount: number) {
  const { mark, before, after } = EUROS[locale];
  const digits = String(Math.round(amount)).replace(/\B(?=(\d{3})+$)/g, mark);
  return before + digits + after;
}

/** The AI agent, cut from the same black paper. */
function Agent() {
  return (
    <svg viewBox="0 0 200 160" className="po-agent" aria-hidden="true">
      <path
        fill="#0a0a0a"
        d="M96 52V27a14 14 0 1 1 8 0v25h62l10 12v72l-10 12H34l-10-12V64l10-12z"
      />
      <g className="po-agent-eyes" fill="#b7ff00">
        <rect x="56" y="80" width="28" height="34" />
        <rect x="116" y="80" width="28" height="34" />
      </g>
    </svg>
  );
}
