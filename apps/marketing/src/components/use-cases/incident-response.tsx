import { getLandingCopy } from "@site/src/content/landing";
import { getPosters } from "@site/src/content/posters";
import type { Locale } from "@site/src/lib/locale";
import { withLocalePrefix } from "@site/src/lib/locale";
import {
  JsonLdScripts,
  generateBreadcrumbSchema,
  generateFaqSchema,
  generateHowToSchema,
  siteOrigin,
} from "@site/src/lib/seo";
import { routes, showcaseUrlFor } from "@site/src/lib/site";
import { FaqList } from "@site/src/components/landing/faq";
import { Band, BandHead, Fold } from "@site/src/components/poster/band";
import { RackPoster } from "@site/src/components/poster/rack-poster";
import { RunPoster } from "@site/src/components/poster/run-poster";
import { SlabButton } from "@site/src/components/poster/slab-button";

/**
 * Incident response as a use case of its own.
 *
 * The homepage tells the governed-access story; the investigation layer
 * (inquiries, fingerprints, cases, autopilot) is what someone opens on the
 * day something leaks, so it gets this page. One leak, in four steps, each
 * with the feature behind it; then the questions people ask.
 */
export function IncidentResponsePage({ locale }: { locale: Locale }) {
  const copy = getLandingCopy(locale);
  const words = getPosters(locale);
  const page = copy.incident;
  const siteUrl = siteOrigin();
  const home = withLocalePrefix(locale, routes.home);
  const homeHref = home === "/" ? "/" : `${home}/`;
  const path = `${withLocalePrefix(locale, routes.incidentResponse)}/`;
  const related = [
    { ...words.start.topics[0], id: "data-access-governance" as const },
    { ...words.start.topics[1], id: "automated-data-governance" as const },
  ];

  return (
    <>
      <JsonLdScripts
        schemas={[
          generateBreadcrumbSchema(siteUrl, [
            { name: "Classifyre", path: homeHref },
            { name: page.breadcrumb, path },
          ]),
          generateHowToSchema({
            name: page.points.title,
            url: `${siteUrl}${path}`,
            steps: page.points.items.map((point, index) => ({
              name: words.rack.steps[index] ?? point.title,
              title: `${point.title}.`,
              say: point.body,
            })),
          }),
          generateFaqSchema(page.faq),
        ]}
      />

      <main className="flex w-full flex-col">
        <section
          aria-labelledby="incident-title"
          data-tone="ink"
          className="cl-bleed pb tp-hero"
        >
          <div className="pb-in">
            <nav aria-label="Breadcrumb" className="tp-crumbs">
              <a href={homeHref}>Classifyre</a>
              <span aria-hidden="true">/</span>
              <span>{page.breadcrumb}</span>
            </nav>
            <div className="tp-open">
              <div>
                <h1 id="incident-title">
                  {page.titleLead} {page.titleHighlight}
                </h1>
                <p className="po-lede">{words.rack.short}</p>
                <div className="po-actions">
                  <SlabButton
                    href={showcaseUrlFor(locale)}
                    tone="accent"
                    external
                  >
                    {page.ctaPrimary}
                  </SlabButton>
                  <SlabButton
                    href={`${withLocalePrefix(locale, `${routes.blog}/cases`)}/`}
                    tone="line"
                  >
                    {page.ctaSecondary}
                  </SlabButton>
                </div>
                <Fold label={words.longer} className="tp-longer">
                  <p>{page.lede}</p>
                </Fold>
              </div>
              <RackPoster
                locale={locale}
                points={page.points.items}
                linkLabel={page.points.linkLabel}
              />
            </div>
          </div>
        </section>

        <Band titleId="incident-points-title">
          <BandHead id="incident-points-title" title={page.points.title} />
          <ul className="tp-points">
            {page.points.items.map((point) => (
              <li key={point.title}>
                <h3>{point.title}</h3>
                <p>{point.body}</p>
              </li>
            ))}
          </ul>
        </Band>

        <FaqList
          id="incident-faq-title"
          title={copy.faq.title}
          items={page.faq}
          locale={locale}
        />

        <RunPoster locale={locale} />

        <Band titleId="related-title">
          <h2 id="related-title" className="pb-h3">
            {words.next}
          </h2>
          <ul className="tp-next">
            {related.map((item) => (
              <li key={item.id}>
                <a href={`${withLocalePrefix(locale, `/${item.id}`)}/`}>
                  <b>{item.name}</b>
                  <span>{words.topics[item.id]}</span>
                </a>
              </li>
            ))}
          </ul>
        </Band>
      </main>
    </>
  );
}
