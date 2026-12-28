import * as React from "react";

import { getPosters } from "@site/src/content/posters";
import { getSemanticLayerCopy } from "@site/src/content/semantic-layer";
import type { Locale } from "@site/src/lib/locale";
import { withLocalePrefix } from "@site/src/lib/locale";
import { docs, routes, showcaseUrlFor } from "@site/src/lib/site";
import { FaqList } from "@site/src/components/landing/faq";
import {
  Band,
  BandHead,
  Fold,
  TextLink,
} from "@site/src/components/poster/band";
import { BrandMark } from "@site/src/components/poster/brand-mark";
import { DemoPanel } from "@site/src/components/poster/demo-panel";
import { logoOf } from "@site/src/components/poster/logo-image";
import { RunPoster } from "@site/src/components/poster/run-poster";
import { SlabButton } from "@site/src/components/poster/slab-button";
import { SpecTable } from "@site/src/components/poster/spec-table";

/**
 * `/semantic-layer/`: one question with two answers, the four words behind
 * it, an ontology to look at, whose number it is, what it does for AI agents,
 * Apache Ossie, how others do it, and what it does not do. Every word is in
 * the static HTML, folded or not.
 */

/** The metrics of the first metrics example, with their meaning. */
const METRICS = "/data-product-examples/data-products?q=Metrics&sort=name";

const TOOLS = [
  { id: "snowflake", name: "Snowflake" },
  { id: "databricks", name: "Databricks" },
  { id: "powerbi", name: "Power BI" },
] as const;
const SYSTEMS = [
  { id: "SALESFORCE", name: "Salesforce" },
  { id: "postgresql", name: "PostgreSQL" },
  { id: "delta", name: "Delta Lake" },
] as const;

/** Logos for a canvas: drawn by React once, then taken from the page. */
function useLogos(ids: readonly string[]) {
  const box = React.useRef<HTMLDivElement | null>(null);
  return {
    holder: (
      <div ref={box} hidden>
        {ids.map((id) => (
          <span key={id}>
            <BrandMark id={id} />
          </span>
        ))}
      </div>
    ),
    load: () =>
      Promise.all(
        Array.from(box.current?.children ?? []).map((one) => logoOf(one)),
      ),
  };
}

export function SemanticLayerPage({ locale }: { locale: Locale }) {
  const copy = getSemanticLayerCopy(locale);
  const words = getPosters(locale);
  const tools = useLogos(TOOLS.map(({ id }) => id));
  const systems = useLogos(SYSTEMS.map(({ id }) => id));
  const home = withLocalePrefix(locale, routes.home);
  const metricsHref = showcaseUrlFor(locale, METRICS);
  const productsHref = `${withLocalePrefix(locale, routes.dataProducts)}/`;
  const separator =
    new Intl.NumberFormat(locale)
      .formatToParts(5.8)
      .find(({ type }) => type === "decimal")?.value ?? ".";

  return (
    <main className="flex w-full flex-col">
      <section
        aria-labelledby="sl-title"
        data-tone="ink"
        className="cl-bleed pb tp-hero"
      >
        <div className="pb-in">
          <nav aria-label="Breadcrumb" className="tp-crumbs">
            <a href={home === "/" ? "/" : `${home}/`}>Classifyre</a>
            <span aria-hidden="true">/</span>
            <span>{copy.meta.breadcrumb}</span>
          </nav>
          <div className="sr-head">
            <h1 id="sl-title" lang={locale} data-short="">
              {copy.hero.h1}
            </h1>
            <div>
              <p className="po-lede">{copy.hero.short}</p>
              <div className="po-actions">
                <SlabButton href={metricsHref} tone="accent" external>
                  {copy.hero.showcase}
                </SlabButton>
                <SlabButton href="#run-it" tone="line">
                  {words.try}
                </SlabButton>
              </div>
            </div>
          </div>
          <DemoPanel
            wide
            className="dm-counters"
            label={copy.hero.label}
            sceneLabel={copy.hero.sceneLabel}
            holdMs={6400}
            firstMs={4200}
            items={copy.hero.states.map((state) => ({
              name: state.name,
              say: <p>{state.say}</p>,
            }))}
            create={async (canvas, options) => {
              const [{ createCounters }, drawn] = await Promise.all([
                import("@site/src/components/poster/counter-scene"),
                tools.load(),
              ]);
              return createCounters(
                canvas,
                {
                  question: copy.hero.question,
                  askers: [
                    copy.hero.askers[0] ?? "",
                    copy.hero.askers[1] ?? "",
                  ],
                  before: [149, 58],
                  separator,
                  card: copy.hero.card,
                  masked: copy.hero.masked,
                  file: copy.hero.file,
                  format: "Apache Ossie",
                  tools: TOOLS.map(({ name }, n) => ({
                    name,
                    logo: logoAt(drawn, n),
                    say: copy.hero.arrives[n] ?? "",
                  })),
                },
                options,
              );
            }}
          />
          {tools.holder}
          <Fold label={words.longer} className="tp-longer">
            <p>{copy.hero.longer}</p>
          </Fold>
        </div>
      </section>

      <Band titleId="sl-terms-title">
        <BandHead
          id="sl-terms-title"
          title={copy.terms.title}
          lede={copy.terms.lede}
        />
        <dl className="sl-terms">
          {copy.terms.items.map((item) => (
            <div key={item.term}>
              <dt>{item.term}</dt>
              <dd>{item.body}</dd>
            </div>
          ))}
        </dl>
        <TextLink href={docs.ontology}>{copy.terms.link}</TextLink>
      </Band>

      <Band id="ontology" titleId="sl-ontology-title" tone="ink">
        <BandHead
          id="sl-ontology-title"
          title={copy.ontology.title}
          lede={copy.ontology.lede}
        />
        <DemoPanel
          wide
          label={copy.ontology.label}
          sceneLabel={copy.ontology.sceneLabel}
          holdMs={5600}
          firstMs={3200}
          items={copy.ontology.states.map((state) => ({
            name: state.name,
            say: <p>{state.say}</p>,
          }))}
          create={async (canvas, options) => {
            const [{ createModel }, drawn] = await Promise.all([
              import("@site/src/components/poster/model-scene"),
              systems.load(),
            ]);
            return createModel(
              canvas,
              {
                objects: copy.ontology.objects,
                amounts: copy.ontology.amounts,
                systems: SYSTEMS.map(({ name }, n) => ({
                  name,
                  logo: logoAt(drawn, n),
                })),
              },
              options,
            );
          }}
        />
        {systems.holder}
        <TextLink href={docs.businessObjects}>{copy.ontology.docs}</TextLink>
      </Band>

      <Band titleId="sl-rights-title" tone="accent">
        <BandHead
          id="sl-rights-title"
          title={copy.rights.title}
          lede={copy.rights.lede}
        />
        <div className="sl-rights">
          <Points items={copy.rights.items} />
          <figure>
            <img
              src="/marketing/semantic-layer/metric-masked.webp"
              alt={copy.rights.imageAlt}
              width={1440}
              height={860}
              loading="lazy"
              decoding="async"
            />
            <figcaption>{copy.rights.caption}</figcaption>
          </figure>
        </div>
      </Band>

      <Band titleId="sl-agents-title">
        <BandHead
          id="sl-agents-title"
          title={copy.agents.title}
          lede={copy.agents.lede}
        />
        <SpecTable columns={copy.agents.columns} rows={copy.agents.rows} />
        <p className="pb-note">{copy.agents.note}</p>
        <TextLink href={docs.metricsForAgents}>{copy.agents.docs}</TextLink>
      </Band>

      <Band id="apache-ossie" titleId="sl-ossie-title" tone="ink">
        <BandHead
          id="sl-ossie-title"
          title={copy.ossie.title}
          lede={copy.ossie.lede}
        />
        <h3 className="pb-h3 sl-stack-title">{copy.ossie.factsTitle}</h3>
        <dl className="pb-facts">
          {copy.ossie.facts.map((fact) => (
            <div key={fact.stat}>
              <dt>{fact.stat}</dt>
              <dd>
                <b>{fact.label}</b> {fact.detail}
              </dd>
            </div>
          ))}
        </dl>
        <h3 className="pb-h3 sl-stack-title">{copy.ossie.stackTitle}</h3>
        <ol className="sl-stack">
          {copy.ossie.stack.map((file) => (
            <li key={file.name}>
              <b>{file.name}</b>
              <span>{file.say}</span>
            </li>
          ))}
        </ol>
        <p className="pb-note">{copy.ossie.note}</p>
        <p className="dp-links">
          <TextLink href={docs.ossie}>{copy.ossie.docs}</TextLink>
          <TextLink href={docs.ossieFiles}>{copy.ossie.files}</TextLink>
        </p>
      </Band>

      <Band id="comparison" titleId="sl-comparison-title">
        <BandHead
          id="sl-comparison-title"
          title={copy.comparison.title}
          lede={copy.comparison.lede}
        />
        <SpecTable
          columns={copy.comparison.columns}
          rows={copy.comparison.rows.map((row) => ({
            aspect: row.vendor,
            cells: row.cells.map((cell, index) => (
              <span
                key={copy.comparison.columns[index + 1]}
                className="dp-cell"
                data-level={cell.level}
              >
                <b>{words.products.marks[cell.level]}</b>
                {cell.label}
              </span>
            )),
          }))}
        />
        <p className="pb-note">{copy.comparison.footnote}</p>
        <TextLink href={`${productsHref}#comparison`}>
          {copy.comparison.link}
        </TextLink>
      </Band>

      <Band titleId="sl-limits-title" tone="ink">
        <BandHead
          id="sl-limits-title"
          title={copy.limits.title}
          lede={copy.limits.lede}
        />
        <Points items={copy.limits.items} />
      </Band>

      <Band titleId="sl-start-title" tone="accent">
        <BandHead id="sl-start-title" title={copy.start.title} />
        <ol className="sl-steps">
          {copy.start.steps.map((step) => (
            <li key={step.title}>
              <h3>{step.title}</h3>
              <p>{step.body}</p>
            </li>
          ))}
        </ol>
        <div className="po-actions">
          <SlabButton href={docs.firstMetric} tone="ink" external>
            {copy.start.tutorial}
          </SlabButton>
          <SlabButton href={metricsHref} tone="line" external>
            {copy.start.showcase}
          </SlabButton>
          <SlabButton href={productsHref} tone="line">
            {copy.start.products}
          </SlabButton>
        </div>
      </Band>

      <FaqList
        id="sl-faq-title"
        title={copy.faq.title}
        lede=""
        items={copy.faq.items}
        locale={locale}
      />
      <RunPoster locale={locale} />
    </main>
  );
}

function logoAt(drawn: readonly HTMLImageElement[], n: number) {
  const found = drawn[n];
  if (!found) throw new Error(`no logo ${n}`);
  return found;
}

function Points({
  items,
}: {
  items: readonly { title: string; body: string }[];
}) {
  return (
    <ul className="tp-points">
      {items.map((item) => (
        <li key={item.title}>
          <h3>{item.title}</h3>
          <p>{item.body}</p>
        </li>
      ))}
    </ul>
  );
}
