import * as React from "react";
import { Check } from "lucide-react";

import {
  ExternalBuildPicture,
  LiveBuildPicture,
  exampleBuildSources,
} from "@workspace/ui/components/data-product-build-picture";

import {
  SAMPLE_ODCS_YAML,
  SAMPLE_ODPS_YAML,
  getDataProductsCopy,
} from "@site/src/content/data-products";
import { getPosters } from "@site/src/content/posters";
import type { Locale } from "@site/src/lib/locale";
import { withLocalePrefix } from "@site/src/lib/locale";
import { docs, routes, showcaseUrlFor } from "@site/src/lib/site";
import { FaqList } from "@site/src/components/landing/faq";
import {
  Band,
  BandHead,
  Choices,
  Fold,
  TextLink,
} from "@site/src/components/poster/band";
import { CopyCode } from "@site/src/components/poster/copy-code";
import { MakingPoster } from "@site/src/components/poster/making-poster";
import { RunPoster } from "@site/src/components/poster/run-poster";
import { SlabButton } from "@site/src/components/poster/slab-button";
import { SpecTable } from "@site/src/components/poster/spec-table";
import { TinPoster } from "@site/src/components/poster/tin-poster";

/**
 * `/data-products/` (EN) and `/de/data-products/` (DE): the tin, how one is
 * made, the two ways to build it, five questions it has to answer, its open
 * format, how others compare, and what it does not do.
 *
 * SEO & GEO crawlability guarantee: every guarantee, both YAML manifests, the
 * boundaries and all FAQs are in the static HTML, folded or not, so Google
 * and `llms-rehype.ts` capture the copy verbatim.
 */

/** On the website every source is shown as scanned and well. */
const EXAMPLE_SOURCES = exampleBuildSources("ok");

export function DataProductsPage({ locale }: { locale: Locale }) {
  const copy = getDataProductsCopy(locale);
  const words = getPosters(locale);
  const [build, setBuild] = React.useState(0);
  const [asked, setAsked] = React.useState(0);
  const home = withLocalePrefix(locale, routes.home);
  const homeHref = home === "/" ? "/" : `${home}/`;
  // The workspace of the case study: public and read-only.
  const showcaseHref = showcaseUrlFor(locale, "/data-products");
  const caseHref = `${withLocalePrefix(locale, "/blog/cases/data-products")}/`;

  return (
    <>
      {/* Without JS nothing can be chosen: show every answer. */}
      <noscript>
        <style>
          {
            ".po-side-say[data-off],.dp-way[data-off],.dp-answer[data-off]{display:block !important}"
          }
        </style>
      </noscript>

      <main className="flex w-full flex-col">
        <TinPoster
          locale={locale}
          hero={{
            crumbs: (
              <nav aria-label="Breadcrumb" className="tp-crumbs">
                <a href={homeHref}>Classifyre</a>
                <span aria-hidden="true">/</span>
                <span>{copy.meta.breadcrumb}</span>
              </nav>
            ),
            title: copy.hero.h1,
            lede: words.products.short,
            actions: (
              <div className="po-actions">
                <SlabButton href={showcaseHref} tone="accent" external>
                  {copy.hero.ctaShowcase}
                </SlabButton>
                <SlabButton href="#run-it" tone="line">
                  {words.try}
                </SlabButton>
              </div>
            ),
            more: (
              <>
                <p>{copy.hero.lede}</p>
                <Ticks items={copy.hero.pillars} />
              </>
            ),
          }}
        />

        <Band titleId="dp-lifecycle-title" tone="ink">
          <BandHead
            id="dp-lifecycle-title"
            title={copy.lifecycle.title}
            lede={copy.lifecycle.lede}
          />
          <MakingPoster locale={locale} steps={copy.lifecycle.steps} />
        </Band>

        <Band titleId="dp-problem-title">
          <BandHead
            id="dp-problem-title"
            title={copy.problem.title}
            lede={copy.problem.lede}
          />
          <Points items={copy.problem.cards} />
        </Band>

        <Band id="two-ways" titleId="dp-two-ways-title" tone="ink">
          <BandHead
            id="dp-two-ways-title"
            title={copy.twoWays.title}
            lede={copy.twoWays.lede}
          />
          <Choices
            label={words.products.buildLabel}
            items={[
              { id: 0, name: words.products.live },
              { id: 1, name: words.products.external },
            ]}
            value={build}
            onChange={setBuild}
          />
          {[
            {
              block: copy.twoWays.liveSql,
              picture: (
                <LiveBuildPicture
                  labels={copy.twoWays.picture}
                  sources={EXAMPLE_SOURCES}
                />
              ),
            },
            {
              block: copy.twoWays.external,
              picture: <ExternalBuildPicture labels={copy.twoWays.picture} />,
            },
          ].map(({ block, picture }, index) => (
            <div
              key={block.title}
              className="dp-way"
              data-off={index === build ? undefined : ""}
            >
              {/* The way data reaches readers, drawn as the app draws it. */}
              <div className="dp-picture dark">{picture}</div>
              <div>
                <h3 className="pb-h3">{block.title}</h3>
                <p>{block.summary}</p>
                <Ticks items={block.bullets} />
              </div>
            </div>
          ))}
        </Band>

        <Band titleId="dp-guarantees-title" tone="accent">
          <BandHead
            id="dp-guarantees-title"
            title={copy.guarantees.title}
            lede={copy.guarantees.lede}
          />
          <div className="dp-asked">
            <Choices
              label={words.products.guaranteesLabel}
              items={copy.guarantees.items.map((item, id) => ({
                id,
                name: words.products.guarantees[id] ?? item.short,
              }))}
              value={asked}
              onChange={setAsked}
              className="pb-choices-tall"
            />
            <div>
              {copy.guarantees.items.map((item, index) => (
                <article
                  key={item.id}
                  id={`guarantee-${item.id}`}
                  className="dp-answer"
                  data-off={index === asked ? undefined : ""}
                >
                  <h3>{item.title}</h3>
                  <p>{item.summary}</p>
                  <Ticks items={item.bullets} />
                  <figure>
                    <img
                      src={item.imageSrc}
                      alt={item.imageAlt}
                      loading="lazy"
                      decoding="async"
                    />
                    <figcaption>{item.caption}</figcaption>
                  </figure>
                </article>
              ))}
            </div>
          </div>
        </Band>

        <Band id="open-standards" titleId="dp-standards-title">
          <BandHead
            id="dp-standards-title"
            title={copy.standards.title}
            lede={copy.standards.lede}
          />
          <div className="tp-detail">
            <div>
              <Ticks items={copy.standards.highlights} />
              <TextLink href={docs.dataProductsStandards}>
                {copy.standards.docsStandardsCta}
              </TextLink>
              {[
                {
                  file: copy.standards.odpsTitle,
                  say: copy.standards.odpsSummary,
                  yaml: SAMPLE_ODPS_YAML,
                },
                {
                  file: copy.standards.odcsTitle,
                  say: copy.standards.odcsSummary,
                  yaml: SAMPLE_ODCS_YAML,
                },
              ].map((manifest) => (
                <Fold key={manifest.file} label={manifest.file}>
                  <div className="dp-yaml">
                    <p>{manifest.say}</p>
                    <CopyCode
                      code={manifest.yaml}
                      label={words.plug.copy}
                      done={words.plug.copied}
                    />
                  </div>
                </Fold>
              ))}
            </div>
            <dl className="pb-facts dp-proof">
              {copy.standards.proof.map((item) => (
                <div key={item.stat}>
                  <dt>{item.stat}</dt>
                  <dd>
                    <b>{item.label}</b> {item.detail}
                  </dd>
                </div>
              ))}
            </dl>
          </div>
        </Band>

        <Band id="comparison" titleId="dp-comparison-title" tone="ink">
          <BandHead
            id="dp-comparison-title"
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
          <p className="dp-links">
            {copy.comparison.links.map((link) => (
              <TextLink key={link.href} href={link.href}>
                {link.label}
              </TextLink>
            ))}
          </p>
        </Band>

        <Band titleId="dp-boundaries-title">
          <BandHead
            id="dp-boundaries-title"
            title={copy.boundaries.title}
            lede={copy.boundaries.lede}
          />
          <Points items={copy.boundaries.items} />
        </Band>

        <Band titleId="dp-closing-title" tone="accent">
          <BandHead id="dp-closing-title" title={copy.bottomCta.title} />
          <div className="po-actions">
            <SlabButton href={showcaseHref} tone="ink" external>
              {copy.bottomCta.showcase}
            </SlabButton>
            <SlabButton href={caseHref} tone="line">
              {copy.bottomCta.caseStudy}
            </SlabButton>
            <SlabButton href={docs.dataProducts} tone="line" external>
              {copy.bottomCta.secondary}
            </SlabButton>
          </div>
        </Band>

        <FaqList
          id="dp-faq-title"
          title={copy.faq.title}
          lede={copy.faq.lede}
          items={copy.faq.items}
          locale={locale}
        />
        <RunPoster locale={locale} />
      </main>
    </>
  );
}

function Ticks({ items }: { items: readonly string[] }) {
  return (
    <ul className="pb-ticks">
      {items.map((item) => (
        <li key={item}>
          <Check aria-hidden="true" strokeWidth={4} />
          {item}
        </li>
      ))}
    </ul>
  );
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
