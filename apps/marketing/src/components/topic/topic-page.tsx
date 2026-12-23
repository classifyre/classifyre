import type { ReactNode } from "react";
import { Check, Minus } from "lucide-react";

import {
  getTopic,
  getTopicChrome,
  topicPath,
  topicUpdated,
  type TopicId,
} from "@site/src/content/topics";
import type {
  ScorecardLevel,
  TopicComparison,
  TopicCopy,
  TopicLiveTest,
  TopicVisualExhibits,
} from "@site/src/content/topics/types";
import { getGantry } from "@site/src/content/gantry";
import { getLandingCopy } from "@site/src/content/landing";
import { getPosters } from "@site/src/content/posters";
import type { Locale } from "@site/src/lib/locale";
import { withLocalePrefix } from "@site/src/lib/locale";
import {
  JsonLdScripts,
  generateBreadcrumbSchema,
  generateFaqSchema,
  generateTechArticleSchema,
  siteOrigin,
} from "@site/src/lib/seo";
import { routes, showcaseUrlFor } from "@site/src/lib/site";
import { FaqList } from "@site/src/components/landing/faq";
import { AccessBoard } from "@site/src/components/poster/access-board";
import {
  Band,
  BandHead,
  Fold,
  TextLink,
} from "@site/src/components/poster/band";
import { GantryPoster } from "@site/src/components/poster/gantry-poster";
import { RequestSorter } from "@site/src/components/poster/request-sorter";
import { RunPoster } from "@site/src/components/poster/run-poster";
import { SamePerson } from "@site/src/components/poster/same-person";
import { ScrubCard } from "@site/src/components/poster/scrub-card";
import { SpecTable } from "@site/src/components/poster/spec-table";
import { SlabButton } from "@site/src/components/poster/slab-button";
import { Calendar, Versus, WhichOne } from "@site/src/components/poster/versus";

/** What each page opens with: the thing it is about, to try. */
function topicObject(
  topic: TopicCopy,
  locale: Locale,
): { tone: "paper" | "ink" | "accent"; object: ReactNode } {
  switch (topic.id) {
    case "data-access-governance":
      return { tone: "ink", object: <AccessBoard locale={locale} /> };
    case "automated-data-governance":
      return { tone: "accent", object: <RequestSorter locale={locale} /> };
    case "salesforce-data-governance":
      return { tone: "ink", object: <ScrubCard locale={locale} /> };
    case "crm-data-governance":
      return { tone: "accent", object: <SamePerson locale={locale} /> };
    default:
      return { tone: "paper", object: null };
  }
}

const LEVELS: Record<ScorecardLevel, number> = {
  native: 3,
  supported: 2,
  partial: 1,
  none: 0,
};

/** A dated live run on the same data: the results, then screenshots of it. */
function LiveTest({ live }: { live: TopicLiveTest }) {
  return (
    <Band titleId="live-test-title">
      <BandHead id="live-test-title" title={live.title} lede={live.lede} />
      <SpecTable columns={live.columns} rows={live.rows} />
      <Figures figures={live.figures} />
      <p className="pb-note">{live.note}</p>
      {live.href && live.linkLabel ? (
        <TextLink href={live.href}>{live.linkLabel}</TextLink>
      ) : null}
    </Band>
  );
}

function VisualExhibits({ exhibits }: { exhibits: TopicVisualExhibits }) {
  return (
    <Band titleId="visual-exhibits-title">
      <BandHead
        id="visual-exhibits-title"
        title={exhibits.title}
        lede={exhibits.lede}
      />
      <Figures figures={exhibits.figures} />
      {exhibits.note ? <p className="pb-note">{exhibits.note}</p> : null}
      {exhibits.href && exhibits.linkLabel ? (
        <TextLink href={exhibits.href}>{exhibits.linkLabel}</TextLink>
      ) : null}
    </Band>
  );
}

function Figures({
  figures,
}: {
  figures: readonly {
    src: string;
    alt: string;
    caption: string;
    fullWidth?: boolean;
  }[];
}) {
  return (
    <div className="tp-figures">
      {figures.map((figure) => (
        <figure key={figure.src} data-wide={figure.fullWidth ? "" : undefined}>
          <img
            src={figure.src}
            alt={figure.alt}
            loading="lazy"
            decoding="async"
          />
          <figcaption>{figure.caption}</figcaption>
        </figure>
      ))}
    </div>
  );
}

function Comparison({
  locale,
  comparison,
}: {
  locale: Locale;
  comparison: TopicComparison;
}) {
  const words = getPosters(locale);
  const { columns, scorecard, tradeoffs } = comparison;

  return (
    <>
      {comparison.architecture ? (
        <Versus locale={locale} architecture={comparison.architecture} />
      ) : null}
      {comparison.liveTest ? <LiveTest live={comparison.liveTest} /> : null}
      {comparison.visualExhibits ? (
        <VisualExhibits exhibits={comparison.visualExhibits} />
      ) : null}

      {tradeoffs ? (
        <Band titleId="tradeoffs-title" tone="accent">
          <BandHead
            id="tradeoffs-title"
            title={tradeoffs.title}
            lede={tradeoffs.lede}
          />
          <div className="tp-trade">
            {[
              { block: tradeoffs.themPros, Icon: Check },
              { block: tradeoffs.usPros, Icon: Check },
              { block: tradeoffs.themCons, Icon: Minus },
              { block: tradeoffs.usCons, Icon: Minus },
            ].map(({ block, Icon }) => (
              <article key={block.heading}>
                <h3>{block.heading}</h3>
                <ul className="pb-ticks">
                  {block.items.map((text) => (
                    <li key={text}>
                      <Icon aria-hidden="true" strokeWidth={4} />
                      {text}
                    </li>
                  ))}
                </ul>
              </article>
            ))}
          </div>
        </Band>
      ) : null}

      <Band titleId="scorecard-title">
        <BandHead
          id="scorecard-title"
          title={scorecard?.title ?? comparison.title}
          lede={scorecard?.lede}
        />
        {scorecard ? (
          <ul className="tp-score">
            {scorecard.items.map((item) => (
              <li key={item.dimension}>
                <h3>{item.dimension}</h3>
                {[
                  { name: columns.them, side: item.them },
                  { name: columns.us, side: item.us },
                ].map(({ name, side }) => (
                  <div key={name}>
                    <b>{name}</b>
                    <i aria-hidden="true">
                      {[0, 1, 2].map((slot) => (
                        <span
                          key={slot}
                          data-on={slot < LEVELS[side.level] ? "" : undefined}
                        />
                      ))}
                    </i>
                    <span>{side.label}</span>
                  </div>
                ))}
              </li>
            ))}
          </ul>
        ) : null}

        <Fold label={words.table} className="tp-spec-fold">
          <div className="tp-spec">
            <h3>{comparison.title}</h3>
            <p>{comparison.asOf}</p>
            <SpecTable
              columns={[columns.aspect, columns.them, columns.us]}
              rows={comparison.rows.map((row) => ({
                aspect: row.aspect,
                cells: [row.them, row.us],
              }))}
            />
          </div>
        </Fold>
        <p className="pb-note">{comparison.note}</p>
        <p className="tp-sources">
          <b>{words.sourcesLabel}</b>
          {comparison.sources.map((source) => (
            <a
              key={source.href}
              href={source.href}
              target="_blank"
              rel="noreferrer"
            >
              {source.label}
            </a>
          ))}
        </p>
      </Band>
    </>
  );
}

export function TopicPage({ locale, id }: { locale: Locale; id: TopicId }) {
  const topic = getTopic(locale, id);
  const chrome = getTopicChrome(locale);
  const words = getPosters(locale);
  const siteUrl = siteOrigin();
  const home = withLocalePrefix(locale, routes.home);
  const homeHref = home === "/" ? "/" : `${home}/`;
  const canonicalPath = topicPath(locale, id);
  const gantry = getGantry(locale, id);
  const { tone, object } = gantry
    ? { tone: "ink" as const, object: null }
    : topicObject(topic, locale);
  const [firstParagraph, ...moreParagraphs] = topic.detail.paragraphs;

  return (
    <>
      <JsonLdScripts
        schemas={[
          generateBreadcrumbSchema(siteUrl, [
            { name: "Classifyre", path: homeHref },
            { name: topic.name, path: canonicalPath },
          ]),
          generateTechArticleSchema({
            siteUrl,
            path: canonicalPath,
            headline: topic.h1,
            description: topic.metaDescription,
            locale,
            keywords: topic.keywords,
            dateModified: topicUpdated(id),
          }),
          generateFaqSchema(topic.faq),
        ]}
      />

      <main className="flex w-full flex-col">
        <section
          aria-labelledby="topic-title"
          data-tone={tone}
          className="cl-bleed pb tp-hero"
        >
          <div className="pb-in">
            <nav aria-label="Breadcrumb" className="tp-crumbs">
              <a href={homeHref}>Classifyre</a>
              <span aria-hidden="true">/</span>
              <span>{topic.name}</span>
            </nav>
            {gantry ? (
              <>
                <div className="sr-head">
                  <h1
                    id="topic-title"
                    data-long={topic.h1.length > 64 ? "" : undefined}
                  >
                    {topic.h1}
                  </h1>
                  <div>
                    <p className="po-lede">{words.topics[id]}</p>
                    <div className="po-actions">
                      <SlabButton
                        href="#run-it"
                        tone={tone === "accent" ? "ink" : "accent"}
                      >
                        {words.try}
                      </SlabButton>
                      <SlabButton
                        href={showcaseUrlFor(locale)}
                        tone="line"
                        external
                      >
                        {getLandingCopy(locale).hero.ctaShowcase}
                      </SlabButton>
                    </div>
                  </div>
                </div>
                <GantryPoster copy={gantry} />
                <Fold label={words.longer} className="tp-longer">
                  <p>{topic.lede}</p>
                </Fold>
              </>
            ) : (
              <div className="tp-open">
                <div>
                  <h1
                    id="topic-title"
                    data-long={topic.h1.length > 64 ? "" : undefined}
                  >
                    {topic.h1}
                  </h1>
                  <p className="po-lede">{words.topics[id]}</p>
                  <div className="po-actions">
                    <SlabButton
                      href="#run-it"
                      tone={tone === "accent" ? "ink" : "accent"}
                    >
                      {words.try}
                    </SlabButton>
                    <SlabButton
                      href={showcaseUrlFor(locale)}
                      tone="line"
                      external
                    >
                      {getLandingCopy(locale).hero.ctaShowcase}
                    </SlabButton>
                  </div>
                  <Fold label={words.longer} className="tp-longer">
                    <p>{topic.lede}</p>
                  </Fold>
                </div>
                {object}
              </div>
            )}
          </div>
        </section>

        {topic.comparison?.chooseWhen ? (
          <Band titleId="decision-title" tone="accent">
            <WhichOne
              chooseWhen={topic.comparison.chooseWhen}
              title={words.versus.fits}
            >
              {id === "microsoft-purview-alternative" ? (
                <Calendar locale={locale} />
              ) : null}
            </WhichOne>
          </Band>
        ) : null}

        <Band titleId="points-title">
          <BandHead id="points-title" title={topic.pointsTitle} />
          <ul className="tp-points">
            {topic.points.map((point) => (
              <li key={point.title}>
                <h3>{point.title}</h3>
                <div>
                  <p>{point.body}</p>
                  {point.href && point.linkLabel ? (
                    <TextLink href={point.href}>{point.linkLabel}</TextLink>
                  ) : null}
                </div>
              </li>
            ))}
          </ul>
        </Band>

        {topic.visualExhibits ? (
          <VisualExhibits exhibits={topic.visualExhibits} />
        ) : null}

        {topic.comparison ? (
          <Comparison locale={locale} comparison={topic.comparison} />
        ) : null}

        <Band titleId="detail-title" tone={topic.comparison ? "ink" : "accent"}>
          <BandHead id="detail-title" title={topic.detail.title} />
          <div className="tp-detail">
            <div>
              <p>{firstParagraph}</p>
              <Fold label={words.practice}>
                <div>
                  {moreParagraphs.map((paragraph) => (
                    <p key={paragraph.slice(0, 32)}>{paragraph}</p>
                  ))}
                  {topic.detail.href && topic.detail.linkLabel ? (
                    <TextLink href={topic.detail.href}>
                      {topic.detail.linkLabel}
                    </TextLink>
                  ) : null}
                </div>
              </Fold>
            </div>
            <aside>
              <h3 className="pb-h3">{words.notDo}</h3>
              <p>{topic.notDo.body}</p>
            </aside>
          </div>
        </Band>

        <FaqList
          id="topic-faq"
          title={chrome.faqTitle}
          items={topic.faq}
          locale={locale}
        />

        <RunPoster locale={locale} />

        <Band titleId="related-title">
          <h2 id="related-title" className="pb-h3">
            {words.next}
          </h2>
          <ul className="tp-next">
            {topic.related.map((relatedId) => (
              <li key={relatedId}>
                <a href={topicPath(locale, relatedId)}>
                  <b>{getTopic(locale, relatedId).name}</b>
                  <span>{words.topics[relatedId]}</span>
                </a>
              </li>
            ))}
          </ul>
        </Band>
      </main>
    </>
  );
}
