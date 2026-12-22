import * as React from "react";
import { Table2 } from "lucide-react";

import { getSecurity } from "@site/src/content/security";
import type { Locale } from "@site/src/lib/locale";
import { withLocalePrefix } from "@site/src/lib/locale";
import {
  JsonLdScripts,
  generateBreadcrumbSchema,
  generateFaqSchema,
  siteOrigin,
} from "@site/src/lib/seo";
import { contactEmail, repoUrl, routes } from "@site/src/lib/site";
import { FaqList } from "@site/src/components/landing/faq";
import { Band, BandHead, TextLink } from "@site/src/components/poster/band";
import { DemoPanel } from "@site/src/components/poster/demo-panel";
import { logoOf } from "@site/src/components/poster/logo-image";
import { PaperFyre } from "@site/src/components/poster/paper-fyre";
import { SlabButton } from "@site/src/components/poster/slab-button";

const policy = `${repoUrl}/blob/main/SECURITY.md`;
const advisory = `${repoUrl}/security/advisories/new`;
const mail = `mailto:${contactEmail}?subject=Security`;

function Points({
  items,
}: {
  items: readonly {
    title: string;
    body: string;
    href?: string;
    link?: string;
  }[];
}) {
  return (
    <ul className="tp-points">
      {items.map((item) => (
        <li key={item.title}>
          <h3>{item.title}</h3>
          <div>
            <p>{item.body}</p>
            {item.href && item.link ? (
              <TextLink href={item.href}>{item.link}</TextLink>
            ) : null}
          </div>
        </li>
      ))}
    </ul>
  );
}

/** /security/: a safe one can look into, its rules, and its limits. */
export function SecurityPage({ locale }: { locale: Locale }) {
  const copy = getSecurity(locale);
  const { hero, rules, leaving, limits, check, tell, talk } = copy;
  const table = React.useRef<HTMLDivElement | null>(null);
  const siteUrl = siteOrigin();
  const home = withLocalePrefix(locale, routes.home);
  const homeHref = home === "/" ? "/" : `${home}/`;
  const path = `${withLocalePrefix(locale, routes.security)}/`;

  return (
    <>
      <JsonLdScripts
        schemas={[
          generateBreadcrumbSchema(siteUrl, [
            { name: "Classifyre", path: homeHref },
            { name: copy.crumb, path },
          ]),
          {
            "@context": "https://schema.org",
            "@type": "WebPage",
            "@id": `${siteUrl}${path}#webpage`,
            url: `${siteUrl}${path}`,
            name: copy.pageName,
            description: copy.pageDescription,
            inLanguage: locale,
          },
          generateFaqSchema(copy.faq),
        ]}
      />
      <main className="flex w-full flex-col">
        <section
          aria-labelledby="security-title"
          data-tone="accent"
          className="cl-bleed pb tp-hero"
        >
          <div className="pb-in">
            <nav aria-label="Breadcrumb" className="tp-crumbs">
              <a href={homeHref}>Classifyre</a>
              <span aria-hidden="true">/</span>
              <span>{copy.crumb}</span>
            </nav>
            <div ref={table} hidden>
              <Table2 />
            </div>
            <div className="tp-open hp-open">
              <div>
                <h1 id="security-title">{hero.title}</h1>
                <p className="po-lede">{hero.lede}</p>
                <div className="po-actions">
                  <SlabButton href={policy} external>
                    {hero.policy}
                  </SlabButton>
                  <SlabButton href="#report" tone="line">
                    {hero.report}
                  </SlabButton>
                </div>
              </div>
              <DemoPanel
                label={hero.label}
                sceneLabel={hero.sceneLabel}
                holdMs={5200}
                items={hero.steps.map((step) => ({
                  name: step.name,
                  say: (
                    <>
                      <p>{step.say}</p>
                      <TextLink href={step.href}>{step.link}</TextLink>
                    </>
                  ),
                }))}
                create={async (canvas, options) => {
                  const [{ createSafe }, picture] = await Promise.all([
                    import("@site/src/components/poster/safe-scene"),
                    logoOf(table.current!),
                  ]);
                  return createSafe(canvas, hero.safe, picture, options);
                }}
              />
            </div>
          </div>
        </section>

        <Band titleId="rules-title">
          <BandHead id="rules-title" title={rules.title} lede={rules.lede} />
          <Points items={rules.items} />
        </Band>

        <Band titleId="leaving-title" tone="ink">
          <BandHead
            id="leaving-title"
            title={leaving.title}
            lede={leaving.lede}
          />
          <dl className="hp-times">
            {leaving.ways.map((way) => (
              <div key={way.time}>
                <dt>
                  <b>{way.time}</b>
                  {way.action}
                </dt>
                <dd>{way.effect}</dd>
              </div>
            ))}
          </dl>
          <TextLink href={hero.steps[4]!.href}>{leaving.link}</TextLink>
        </Band>

        <Band titleId="limits-title">
          <BandHead id="limits-title" title={limits.title} lede={limits.lede} />
          <Points items={limits.items} />
        </Band>

        <Band titleId="check-title" tone="ink">
          <BandHead id="check-title" title={check.title} lede={check.lede} />
          <Points items={check.items} />
        </Band>

        <Band id="report" titleId="report-title" tone="accent">
          <div className="hp-after">
            <div>
              <BandHead id="report-title" title={tell.title} lede={tell.body} />
              <div className="po-actions">
                <SlabButton href={mail}>{tell.mail}</SlabButton>
                <SlabButton href={advisory} tone="line" external>
                  {tell.github}
                </SlabButton>
              </div>
              <div className="hp-policy">
                <TextLink href={policy}>{tell.policy}</TextLink>
              </div>
              <h3 className="pb-h3 hp-talk">{talk.title}</h3>
              <div className="hp-links">
                <TextLink href={`${withLocalePrefix(locale, routes.support)}/`}>
                  {talk.cta}
                </TextLink>
                <TextLink href={`${withLocalePrefix(locale, routes.privacy)}/`}>
                  {talk.privacy}
                </TextLink>
              </div>
            </div>
            <PaperFyre pose="guard" alt="" glance={-0.7} className="hp-fyre" />
          </div>
        </Band>

        <FaqList
          id="security-faq-title"
          title={copy.faqTitle}
          items={copy.faq}
          locale={locale}
        />
      </main>
    </>
  );
}
