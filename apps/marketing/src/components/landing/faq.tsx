import { ChevronDown } from "lucide-react";

import { getLandingCopy } from "@site/src/content/landing";
import type { Locale } from "@site/src/lib/locale";
import {
  LandingHead,
  LandingSection,
  Micro,
} from "@site/src/components/landing/motifs";

/**
 * FAQ, set as the last exhibit: hairline rows on the reading measure, with
 * the questions people actually type into search engines.
 *
 * Uses native `<details>` + `<summary>` (rather than JS-unmounted `<button>`
 * accordions) so every question and answer stays 100% present in static HTML,
 * Google indexing, and `llms-full.txt` / per-page `.md` exports alongside
 * `FAQPage` JSON-LD.
 */
export function FaqList({
  id,
  mark,
  title,
  lede,
  items,
  locale,
}: {
  id: string;
  mark: string;
  title: string;
  lede?: string;
  items: readonly { q: string; a: string; href?: string; linkLabel?: string }[];
  locale: Locale;
}) {
  return (
    <LandingSection className="py-20 lg:py-28">
      <div className="grid gap-12 lg:grid-cols-12 lg:gap-10">
        <div className="lg:col-span-4">
          <div className="lg:sticky lg:top-24">
            <LandingHead
              id={id}
              mark={mark}
              title={title}
              lede={lede || undefined}
            />
          </div>
        </div>

        <div className="lg:col-span-8">
          <div className="w-full">
            {items.map((item) => (
              <details
                key={item.q}
                name={id}
                className="group border-t-2 border-foreground/80 last:border-b-2"
              >
                <summary className="flex cursor-pointer list-none items-center justify-between gap-4 py-5 text-left text-foreground marker:content-none [&::-webkit-details-marker]:hidden">
                  <span className="font-sans text-base font-semibold leading-snug text-foreground sm:text-lg">
                    {item.q}
                  </span>
                  <ChevronDown
                    aria-hidden="true"
                    className="size-4 shrink-0 text-accent-ink transition-transform duration-200 group-open:rotate-180 dark:text-accent"
                  />
                </summary>
                <div className="pb-6">
                  <p className="max-w-2xl text-sm leading-7 text-muted-foreground sm:text-base sm:leading-8">
                    {item.a}
                  </p>
                  {item.href && item.linkLabel ? (
                    <a
                      href={item.href}
                      className="mt-3 inline-block font-mono text-[10px] font-bold uppercase tracking-[0.16em] text-accent-ink underline-offset-4 hover:underline dark:text-accent"
                    >
                      {item.linkLabel} →
                    </a>
                  ) : null}
                </div>
              </details>
            ))}
          </div>

          <Micro className="mt-8 block text-muted-foreground">
            {locale === "de"
              ? "Mehr Detail in der Dokumentation · docs.classifyre.com"
              : "More detail lives in the docs · docs.classifyre.com"}
          </Micro>
        </div>
      </div>
    </LandingSection>
  );
}

export function Faq({ locale }: { locale: Locale }) {
  const copy = getLandingCopy(locale);
  return (
    <FaqList
      id="faq-title"
      mark={copy.faq.marker}
      title={copy.faq.title}
      lede={copy.faq.lede}
      items={copy.faq.items}
      locale={locale}
    />
  );
}
