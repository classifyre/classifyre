import * as React from "react";
import { BarChart3, Bot, Table2, Terminal } from "lucide-react";

import { SourceIcon } from "@workspace/ui/components/source-icon";

import { getHome } from "@site/src/content/home";
import type { Locale } from "@site/src/lib/locale";
import { withLocalePrefix } from "@site/src/lib/locale";
import { routes } from "@site/src/lib/site";
import { sourceCatalogEntries } from "@site/src/components/source-showcase";
import { Band, BandHead, TextLink } from "@site/src/components/poster/band";
import {
  useOnScreen,
  useReducedMotion,
} from "@site/src/components/poster/hooks";

const HOLD_MS = 4200;

const SOURCES = [
  { type: "POSTGRESQL", name: "PostgreSQL" },
  { type: "MSSQL", name: "SQL Server" },
  { type: "SNOWFLAKE", name: "Snowflake" },
  { type: "DATABRICKS", name: "Databricks" },
  { type: "SALESFORCE", name: "Salesforce" },
  { type: "S3_COMPATIBLE_STORAGE", name: "S3" },
  { type: "MICROSOFT_365", name: "Microsoft 365" },
  { type: "CONFLUENCE", name: "Confluence" },
] as const;

const TOOLS = { bi: BarChart3, sheet: Table2, sql: Terminal, ai: Bot };

const TOTAL = sourceCatalogEntries().filter(
  (entry) => String(entry.type) !== "CUSTOM",
).length;

/**
 * Where Classifyre sits: data on the left, tools on the right, and between
 * them a stack of slabs, one per main feature. The slab in use slides out,
 * and what flows from left to right flows through it.
 */
export function LayerPoster({ locale }: { locale: Locale }) {
  const copy = getHome(locale).layer;
  const box = React.useRef<HTMLDivElement | null>(null);
  const [at, setAt] = React.useState(0);
  const [auto, setAuto] = React.useState(true);
  const visible = useOnScreen(box, "-20% 0px");
  const still = useReducedMotion();
  const count = copy.features.length;

  // Once through and back to the top; the first tap ends it.
  const [steps, setSteps] = React.useState(0);
  React.useEffect(() => {
    if (!auto || !visible || still || steps >= count) return;
    const id = window.setTimeout(() => {
      setAt((n) => (n + 1) % count);
      setSteps((n) => n + 1);
    }, HOLD_MS);
    return () => window.clearTimeout(id);
  }, [auto, visible, still, steps, count]);

  return (
    <Band titleId="layer-title" className="ly">
      <BandHead id="layer-title" title={copy.title} lede={copy.lede} />
      <div
        ref={box}
        className="ly-in"
        style={{ "--at": at, "--count": count } as React.CSSProperties}
        data-moves={visible && !still ? "" : undefined}
      >
        <div className="ly-side">
          <h3>{copy.sourcesTitle}</h3>
          <ul className="ly-sources">
            {SOURCES.map((source) => (
              <li key={source.type}>
                <SourceIcon source={source.type} size="lg" />
                <span>{source.name}</span>
              </li>
            ))}
          </ul>
          <TextLink href={`${withLocalePrefix(locale, routes.sources)}/`}>
            {copy.sourcesAll(TOTAL)}
          </TextLink>
        </div>

        <Lines at={at} />

        <div className="ly-stack">
          <ol aria-label={copy.label}>
            {copy.features.map((feature, index) => (
              <li key={feature.name} data-at={index === at ? "" : undefined}>
                <button
                  type="button"
                  aria-expanded={index === at}
                  onClick={() => {
                    setAuto(false);
                    setAt(index);
                  }}
                >
                  {feature.name}
                </button>
                <div className="ly-say">
                  <div>
                    <p>{feature.say}</p>
                    <a href={`${withLocalePrefix(locale, feature.href)}/`}>
                      {feature.link}
                    </a>
                  </div>
                </div>
              </li>
            ))}
          </ol>
          <p className="ly-base">
            <b>{copy.host}</b>
            {copy.base}
          </p>
        </div>

        <Lines at={at} out />

        <div className="ly-side">
          <h3>{copy.toolsTitle}</h3>
          <ul className="ly-tools">
            {copy.tools.map((tool) => {
              const Icon = TOOLS[tool.id as keyof typeof TOOLS];
              return (
                <li key={tool.id}>
                  <Icon aria-hidden="true" strokeWidth={2.25} />
                  <span>{tool.name}</span>
                </li>
              );
            })}
          </ul>
        </div>
      </div>
    </Band>
  );
}

/** Four lines into the slab in use, or out of it. */
function Lines({ at, out }: { at: number; out?: boolean }) {
  // In step with the row heights in poster-home.css.
  const y = 15.1 + at * 11.4;
  return (
    <svg
      className="ly-lines"
      viewBox="0 0 100 100"
      preserveAspectRatio="none"
      aria-hidden="true"
      data-out={out ? "" : undefined}
    >
      {Array.from({ length: 4 }, (_, n) => {
        const far = 13.8 + n * 15.06;
        const [a, b] = out ? [y, far] : [far, y];
        const d = `M0 ${a}C50 ${a} 50 ${b} 100 ${b}`;
        return (
          <g key={n}>
            <path d={d} />
            <path
              d={d}
              className="ly-pulse"
              style={{ "--n": n } as React.CSSProperties}
            />
          </g>
        );
      })}
    </svg>
  );
}
