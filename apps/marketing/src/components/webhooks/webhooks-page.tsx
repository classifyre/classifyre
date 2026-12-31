import { getPosters } from "@site/src/content/posters";
import { getWebhooksCopy } from "@site/src/content/webhooks";
import type { Locale } from "@site/src/lib/locale";
import { withLocalePrefix } from "@site/src/lib/locale";
import { docs, routes } from "@site/src/lib/site";
import { FaqList } from "@site/src/components/landing/faq";
import {
  Band,
  BandHead,
  Fold,
  TextLink,
} from "@site/src/components/poster/band";
import { DemoPanel } from "@site/src/components/poster/demo-panel";
import { RunPoster } from "@site/src/components/poster/run-poster";
import { SlabButton } from "@site/src/components/poster/slab-button";
import { SpecTable } from "@site/src/components/poster/spec-table";

/**
 * `/webhooks/`: one message through the tube post, what one mistake does to a
 * channel, the events, the gate on the other side, what never leaves, how
 * others do it, and what it does not do.
 */
export function WebhooksPage({ locale }: { locale: Locale }) {
  const copy = getWebhooksCopy(locale);
  const words = getPosters(locale);
  const home = withLocalePrefix(locale, routes.home);
  const page = (route: string) => `${withLocalePrefix(locale, route)}/`;
  const say = (states: readonly { name: string; say: string }[]) =>
    states.map((state) => ({ name: state.name, say: <p>{state.say}</p> }));

  return (
    <main className="flex w-full flex-col">
      <section
        aria-labelledby="wh-title"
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
            <h1 id="wh-title" lang={locale} data-short="">
              {copy.hero.h1}
            </h1>
            <div>
              <p className="po-lede">{copy.hero.short}</p>
              <div className="po-actions">
                <SlabButton href={docs.webhooks} tone="accent" external>
                  {copy.hero.docs}
                </SlabButton>
                <SlabButton href="#run-it" tone="line">
                  {words.try}
                </SlabButton>
              </div>
            </div>
          </div>
          <DemoPanel
            wide
            className="wh-post"
            label={copy.hero.label}
            sceneLabel={copy.hero.sceneLabel}
            holdMs={6200}
            firstMs={3000}
            items={say(copy.hero.states)}
            create={async (canvas, options) => {
              const { createPost } =
                await import("@site/src/components/poster/post-scene");
              return createPost(canvas, copy.hero, options);
            }}
          />
          <Fold label={words.longer} className="tp-longer">
            <p>{copy.hero.longer}</p>
          </Fold>
        </div>
      </section>

      <Band id="one-message" titleId="wh-flood-title">
        <BandHead
          id="wh-flood-title"
          title={copy.flood.title}
          lede={copy.flood.lede}
        />
        <DemoPanel
          wide
          label={copy.flood.label}
          sceneLabel={copy.flood.sceneLabel}
          holdMs={6000}
          firstMs={5200}
          items={say(copy.flood.states)}
          create={async (canvas, options) => {
            const { createFlood } =
              await import("@site/src/components/poster/flood-scene");
            return createFlood(canvas, copy.flood, options);
          }}
        />
        <TextLink href={docs.automaticIncidents}>{copy.flood.docs}</TextLink>
      </Band>

      <Band id="events" titleId="wh-events-title" tone="accent">
        <BandHead
          id="wh-events-title"
          title={copy.events.title}
          lede={copy.events.lede}
        />
        <dl className="sl-terms">
          {copy.events.items.map((item) => (
            <div key={item.term}>
              <dt>{item.term}</dt>
              <dd>{item.body}</dd>
            </div>
          ))}
        </dl>
        <TextLink href={docs.webhookEvents}>{copy.events.link}</TextLink>
      </Band>

      <Band id="signature" titleId="wh-verify-title" tone="ink">
        <BandHead
          id="wh-verify-title"
          title={copy.verify.title}
          lede={copy.verify.lede}
        />
        <DemoPanel
          wide
          label={copy.verify.label}
          sceneLabel={copy.verify.sceneLabel}
          holdMs={6000}
          firstMs={5000}
          items={say(copy.verify.states)}
          create={async (canvas, options) => {
            const { createGate } =
              await import("@site/src/components/poster/gate-scene");
            return createGate(canvas, copy.verify, options);
          }}
        />
        <TextLink href={docs.webhookVerify}>{copy.verify.docs}</TextLink>
      </Band>

      <Band titleId="wh-safe-title">
        <BandHead
          id="wh-safe-title"
          title={copy.safe.title}
          lede={copy.safe.lede}
        />
        <Points items={copy.safe.items} />
        <TextLink href={docs.webhookSecurity}>{copy.safe.link}</TextLink>
      </Band>

      <Band id="comparison" titleId="wh-comparison-title">
        <BandHead
          id="wh-comparison-title"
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
        <TextLink href={`${page(routes.dataProducts)}#comparison`}>
          {copy.comparison.link}
        </TextLink>
      </Band>

      <Band titleId="wh-limits-title" tone="ink">
        <BandHead
          id="wh-limits-title"
          title={copy.limits.title}
          lede={copy.limits.lede}
        />
        <Points items={copy.limits.items} />
      </Band>

      <Band titleId="wh-start-title" tone="accent">
        <BandHead id="wh-start-title" title={copy.start.title} />
        <ol className="sl-steps">
          {copy.start.steps.map((step) => (
            <li key={step.title}>
              <h3>{step.title}</h3>
              <p>{step.body}</p>
            </li>
          ))}
        </ol>
        <div className="po-actions">
          <SlabButton href={docs.webhooks} tone="ink" external>
            {copy.start.docs}
          </SlabButton>
          <SlabButton href={docs.webhookChat} tone="line" external>
            {copy.start.chat}
          </SlabButton>
          <SlabButton href={page(routes.incidentResponse)} tone="line">
            {copy.start.incidents}
          </SlabButton>
        </div>
      </Band>

      <FaqList
        id="wh-faq-title"
        title={copy.faq.title}
        lede=""
        items={copy.faq.items}
        locale={locale}
      />
      <RunPoster locale={locale} />
    </main>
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
