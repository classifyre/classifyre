import type { Locale } from "@site/src/lib/locale";

import { Convert } from "@site/src/components/landing/convert";
import { DataProductsSpotlight } from "@site/src/components/landing/data-products-spotlight";
import { Faq } from "@site/src/components/landing/faq";
import { Hero } from "@site/src/components/landing/hero";
import { Journey } from "@site/src/components/landing/journey";
import { Sectors } from "@site/src/components/landing/sectors";
import { SourcesTape } from "@site/src/components/landing/sources-tape";
import { Tension } from "@site/src/components/landing/tension";

/**
 * The marketing landing page, shared by both locales.
 *
 * Section rhythm is deliberate: night band (hero) / paper (problem) /
 * night band (the journey) / paper (sectors) / night band (conversion) /
 * paper (FAQ), so the
 * page breathes as one document instead of repeating one section template.
 * The Docusaurus navbar and footer wrap this page.
 *
 * The case file (investigation) lives on its own use-case page,
 * `/use-cases/incident-response`: governed access is the homepage's story.
 */
export function LandingPage({ locale }: { locale: Locale }) {
  return (
    <>
      {/* Without JS the in-view reveals never fire and stages never light:
          show everything. */}
      <noscript>
        <style>
          {
            ".cl-reveal,.cl-stage{opacity:1 !important;transform:none !important}"
          }
        </style>
      </noscript>
      <main className="flex w-full flex-col">
        <Hero locale={locale} />
        <Tension locale={locale} />
        <SourcesTape locale={locale} />
        <Journey locale={locale} />
        <DataProductsSpotlight locale={locale} />
        <Sectors locale={locale} />
        <Convert locale={locale} />
        <Faq locale={locale} />
      </main>
    </>
  );
}
