import { Plus } from "lucide-react";

import { getLandingCopy } from "@site/src/content/landing";
import type { Locale } from "@site/src/lib/locale";
import { docs } from "@site/src/lib/site";
import { Band, BandHead, TextLink } from "@site/src/components/poster/band";

/**
 * The questions people actually type into search engines.
 *
 * Uses native `<details>` + `<summary>` (rather than JS-unmounted `<button>`
 * accordions) so every question and answer stays 100% present in static HTML,
 * Google indexing, and `llms-full.txt` / per-page `.md` exports alongside
 * `FAQPage` JSON-LD.
 */
export function FaqList({
  id,
  title,
  lede,
  items,
  locale,
}: {
  id: string;
  title: string;
  lede?: string;
  items: readonly { q: string; a: string; href?: string; linkLabel?: string }[];
  locale: Locale;
}) {
  return (
    <Band titleId={id}>
      <div className="fq">
        <div>
          <BandHead id={id} title={title} lede={lede || undefined} />
          <TextLink href={docs.root}>
            {locale === "de" ? "Mehr in der Dokumentation" : "More in the docs"}
          </TextLink>
        </div>
        <div>
          {items.map((item) => (
            <details key={item.q} name={id}>
              <summary>
                <span>{item.q}</span>
                <Plus aria-hidden="true" strokeWidth={3.5} />
              </summary>
              <div>
                <p>{item.a}</p>
                {item.href && item.linkLabel ? (
                  <TextLink href={item.href}>{item.linkLabel}</TextLink>
                ) : null}
              </div>
            </details>
          ))}
        </div>
      </div>
    </Band>
  );
}

export function Faq({ locale }: { locale: Locale }) {
  const copy = getLandingCopy(locale);
  return (
    <FaqList
      id="faq-title"
      title={copy.faq.title}
      lede={copy.faq.lede}
      items={copy.faq.items}
      locale={locale}
    />
  );
}
