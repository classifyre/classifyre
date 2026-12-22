import { getSupport } from "@site/src/content/support";
import type { Locale } from "@site/src/lib/locale";
import { withLocalePrefix } from "@site/src/lib/locale";
import {
  JsonLdScripts,
  generateBreadcrumbSchema,
  generateContactPageSchema,
  generateFaqSchema,
  siteOrigin,
} from "@site/src/lib/seo";
import {
  contactEmail,
  docs,
  repoUrl,
  routes,
  showcaseUrlFor,
} from "@site/src/lib/site";
import { FaqList } from "@site/src/components/landing/faq";
import { Band, BandHead, TextLink } from "@site/src/components/poster/band";
import { DemoPanel } from "@site/src/components/poster/demo-panel";
import { PaperFyre } from "@site/src/components/poster/paper-fyre";
import { SlabButton } from "@site/src/components/poster/slab-button";
import { MessageBuilder } from "@site/src/components/support/message-builder";

/**
 * /support/: for companies that want Classifyre to fit them. A key is cut
 * for their company, they click their message together, and whoever decides
 * finds the four answers they need.
 */
export function SupportPage({ locale }: { locale: Locale }) {
  const copy = getSupport(locale);
  const { hero, write, decide, after, self } = copy;
  const siteUrl = siteOrigin();
  const home = withLocalePrefix(locale, routes.home);
  const homeHref = home === "/" ? "/" : `${home}/`;
  const path = `${withLocalePrefix(locale, routes.support)}/`;
  const places: Record<string, string> = {
    docs: docs.root,
    showcase: showcaseUrlFor(locale),
    issues: `${repoUrl}/issues`,
    releases: `${withLocalePrefix(locale, routes.releaseNotes)}/`,
  };

  return (
    <>
      <JsonLdScripts
        schemas={[
          generateBreadcrumbSchema(siteUrl, [
            { name: "Classifyre", path: homeHref },
            { name: copy.crumb, path },
          ]),
          generateContactPageSchema(siteUrl, path, locale),
          generateFaqSchema(copy.faq),
        ]}
      />
      <main className="flex w-full flex-col">
        <section
          aria-labelledby="support-title"
          data-tone="ink"
          className="cl-bleed pb tp-hero"
        >
          <div className="pb-in">
            <nav aria-label="Breadcrumb" className="tp-crumbs">
              <a href={homeHref}>Classifyre</a>
              <span aria-hidden="true">/</span>
              <span>{copy.crumb}</span>
            </nav>
            <div className="tp-open hp-open hp-big">
              <div>
                <h1 id="support-title">{hero.title}</h1>
                <p className="po-lede">{hero.lede}</p>
                <div className="po-actions">
                  <SlabButton href="#message" tone="accent">
                    {hero.write}
                  </SlabButton>
                  <SlabButton
                    href={showcaseUrlFor(locale)}
                    tone="line"
                    external
                  >
                    {hero.see}
                  </SlabButton>
                </div>
                <p className="hp-mail">
                  <a href={`mailto:${contactEmail}`}>{contactEmail}</a>
                </p>
              </div>
              <DemoPanel
                label={hero.label}
                sceneLabel={hero.sceneLabel}
                items={hero.steps.map(({ name, say }) => ({
                  name,
                  say: <p>{say}</p>,
                }))}
                create={(canvas, options) =>
                  import("@site/src/components/poster/key-scene").then(
                    ({ createKey }) => createKey(canvas, hero, options),
                  )
                }
              />
            </div>
          </div>
        </section>

        <Band id="message" titleId="message-title" tone="accent">
          <BandHead id="message-title" title={write.title} lede={write.lede} />
          <MessageBuilder words={write} />
          <p className="hp-or">
            {write.or} <a href={`mailto:${contactEmail}`}>{contactEmail}</a>
          </p>
        </Band>

        <Band titleId="decide-title">
          <BandHead id="decide-title" title={decide.title} />
          <ul className="tp-points">
            {decide.items.map((item) => (
              <li key={item.q}>
                <h3>{item.q}</h3>
                <div>
                  <p>{item.a}</p>
                  {item.href && item.link ? (
                    <TextLink href={`${withLocalePrefix(locale, item.href)}/`}>
                      {item.link}
                    </TextLink>
                  ) : null}
                </div>
              </li>
            ))}
          </ul>
        </Band>

        <Band titleId="after-title" tone="ink">
          <div className="hp-after">
            <div>
              <BandHead id="after-title" title={after.title} />
              <ol className="hp-steps">
                {after.steps.map((step, index) => (
                  <li key={step.name}>
                    <b aria-hidden="true">{index + 1}</b>
                    <div>
                      <h3>{step.name}</h3>
                      <p>{step.say}</p>
                    </div>
                  </li>
                ))}
              </ol>
              <div className="po-actions">
                <SlabButton href="#message" tone="accent">
                  {hero.write}
                </SlabButton>
              </div>
              <p className="hp-mail">{after.asking}</p>
            </div>
            <PaperFyre pose="wave" alt="" glance={-0.7} className="hp-fyre" />
          </div>
        </Band>

        <Band titleId="self-title">
          <BandHead id="self-title" title={self.title} />
          <ul className="hp-self">
            {self.links.map((link) => (
              <li key={link.to}>
                <TextLink href={places[link.to]!}>{link.name}</TextLink>
                <p>{link.say}</p>
              </li>
            ))}
          </ul>
        </Band>

        <FaqList
          id="support-faq-title"
          title={copy.faqTitle}
          items={copy.faq}
          locale={locale}
        />
      </main>
    </>
  );
}
