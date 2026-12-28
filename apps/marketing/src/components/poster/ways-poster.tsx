import * as React from "react";
import { NotebookPen, SquareTerminal, Workflow, Zap } from "lucide-react";

import {
  ExternalBuildPicture,
  LiveBuildPicture,
  WorkflowBuildPicture,
  exampleBuildSources,
} from "@workspace/ui/components/data-product-build-picture";

import type { DataProductsPageCopy } from "@site/src/content/data-products";
import { getHome } from "@site/src/content/home";
import { getLandingCopy } from "@site/src/content/landing";
import type { Locale } from "@site/src/lib/locale";
import { showcaseUrlFor } from "@site/src/lib/site";
import { tinSides } from "@site/src/lib/tables";
import { TextLink } from "@site/src/components/poster/band";
import { BrandMark } from "@site/src/components/poster/brand-mark";
import { DemoPanel } from "@site/src/components/poster/demo-panel";
import { logoOf } from "@site/src/components/poster/logo-image";

const SOURCES = [
  { id: "postgresql", name: "PostgreSQL" },
  { id: "SALESFORCE", name: "Salesforce" },
  { id: "delta", name: "Delta Lake" },
] as const;
const PIPELINES = [
  { id: "", name: "dbt" },
  { id: "databricks", name: "Databricks" },
  { id: "snowflake", name: "Snowflake" },
  { id: "airflow", name: "Airflow" },
] as const;
const LOGOS = [
  ...SOURCES.map(({ id }) => id),
  ...PIPELINES.flatMap(({ id }) => (id ? [id] : [])),
  "python",
  "spark",
];
const ICONS = [SquareTerminal, NotebookPen, Zap, Workflow];

/** On the website every source is shown as scanned and well. */
const EXAMPLE_SOURCES = exampleBuildSources("ok");

/**
 * The four ways a Data Product is built: at work in the hall, and below it
 * the path of the data as the app draws it, with when to take which.
 */
export function WaysPoster({
  locale,
  copy,
}: {
  locale: Locale;
  copy: DataProductsPageCopy["ways"];
}) {
  const logos = React.useRef<HTMLDivElement | null>(null);
  const { chain } = getHome(locale);
  const [inside] = tinSides(locale, 0);
  const steps = (run: string) => ({
    title: copy.flow.title,
    steps: [copy.flow.read, run, copy.flow.check] as const,
    table: copy.flow.table,
  });
  const pictures: Record<string, React.ReactNode> = {
    live_sql: (
      <LiveBuildPicture labels={copy.picture} sources={EXAMPLE_SOURCES} />
    ),
    workflow: (
      <WorkflowBuildPicture
        labels={copy.picture}
        workflow={{
          ...steps(copy.flow.run),
          description: copy.flow.description,
        }}
        sources={EXAMPLE_SOURCES}
      />
    ),
    workflow_spark: (
      <WorkflowBuildPicture
        labels={copy.picture}
        workflow={{
          ...steps(copy.flow.runSpark),
          description: copy.flow.sparkDescription,
        }}
        sources={EXAMPLE_SOURCES}
        spark
      />
    ),
    external: <ExternalBuildPicture labels={copy.picture} />,
  };

  return (
    <>
      <DemoPanel
        wide
        className="dm-ways"
        label={copy.label}
        sceneLabel={copy.sceneLabel}
        holdMs={7200}
        firstMs={5600}
        items={copy.items.map((item, index) => {
          const Icon = ICONS[index] ?? SquareTerminal;
          return {
            name: item.name,
            icon: <Icon aria-hidden="true" />,
            say: (
              <div className="dp-way">
                <div>
                  <p>{item.say}</p>
                  <dl className="dp-when">
                    <div>
                      <dt>{copy.fresh}</dt>
                      <dd>{item.fresh}</dd>
                    </div>
                    <div>
                      <dt>{copy.take}</dt>
                      <dd>{item.take}</dd>
                    </div>
                    <div>
                      <dt>
                        <a
                          href={showcaseUrlFor(locale, item.path)}
                          target="_blank"
                          rel="noopener noreferrer"
                        >
                          {copy.example}
                        </a>
                      </dt>
                      <dd>{item.example}</dd>
                    </div>
                  </dl>
                  <TextLink href={item.href}>{copy.docs}</TextLink>
                </div>
                {/* The way data reaches readers, drawn as the app draws it. */}
                <div className="dp-picture dark">{pictures[item.id]}</div>
              </div>
            ),
          };
        })}
        create={async (canvas, options) => {
          const [{ createWays }, drawn] = await Promise.all([
            import("@site/src/components/poster/ways-scene"),
            Promise.all(
              Array.from(logos.current?.children ?? []).map((holder, index) =>
                // On the black screen of the machine the mark is white.
                logoOf(holder, LOGOS[index] === "python" ? "#fff" : undefined),
              ),
            ),
          ]);
          const logo = (id: string) => {
            const found = drawn[(LOGOS as readonly string[]).indexOf(id)];
            if (!found) throw new Error(`no logo for ${id}`);
            return found;
          };
          if (!inside) throw new Error("no label");
          return createWays(
            canvas,
            {
              name: chain.tables[0]?.name ?? "",
              sides: [inside, inside],
              seal: getLandingCopy(locale).tin.seal,
              sources: SOURCES.map(({ id, name }) => ({
                name,
                logo: logo(id),
              })),
              fresh: copy.items.map((item) => item.sign),
              workflow: { title: "Python", logo: logo("python") },
              spark: { title: "Apache Spark", logo: logo("spark") },
              pipeline: copy.picture.pipeline,
              pipelines: PIPELINES.map(({ id, name }) => ({
                name,
                logo: id ? logo(id) : undefined,
              })),
            },
            options,
          );
        }}
      />
      <div ref={logos} hidden>
        {LOGOS.map((id) => (
          <span key={id}>
            <BrandMark id={id} />
          </span>
        ))}
      </div>
    </>
  );
}
