import { Check } from "lucide-react";

import { getLandingCopy } from "@site/src/content/landing";
import type { Locale } from "@site/src/lib/locale";
import { withLocalePrefix } from "@site/src/lib/locale";
import { docs, routes } from "@site/src/lib/site";
import {
  Enter,
  LandingHead,
  LandingSection,
  Micro,
} from "@site/src/components/landing/motifs";

/**
 * Tight, visual-first "Inside the real Data Products storefront" spotlight band
 * between Journey (schematic demos) and Sectors. Leads with a real Skaffold UI
 * screenshot and 3 concise proof points — intentionally distinct from Stage 04.
 */
export function DataProductsSpotlight({ locale }: { locale: Locale }) {
  const s = getLandingCopy(locale).spotlight;
  const pageHref = `${withLocalePrefix(locale, routes.dataProducts)}/`;

  return (
    <LandingSection className="py-16 lg:py-24">
      <div
        aria-labelledby="data-products-spotlight-title"
        className="grid items-center gap-10 lg:grid-cols-12 lg:gap-12"
      >
        <div className="min-w-0 lg:col-span-5">
          <LandingHead
            id="data-products-spotlight-title"
            mark={s.marker}
            title={s.title}
            lede={s.lede}
          />

          <ul className="mt-7 space-y-3.5">
            {s.points.map((point) => (
              <li
                key={point}
                className="flex items-start gap-3 text-sm leading-6 text-foreground/90 sm:text-[15px]"
              >
                <span
                  aria-hidden="true"
                  className="mt-1 inline-flex size-4 shrink-0 items-center justify-center bg-accent text-black"
                >
                  <Check className="size-3" strokeWidth={2.8} />
                </span>
                <span>{point}</span>
              </li>
            ))}
          </ul>

          <div className="mt-8 flex flex-wrap items-center gap-3">
            <a
              href={pageHref}
              className="inline-flex items-center border-2 border-foreground bg-foreground px-5 py-2.5 font-mono text-[11px] font-bold uppercase tracking-[0.18em] text-background transition-colors hover:border-accent hover:bg-accent hover:text-black"
            >
              {s.ctaPrimary} →
            </a>
            <a
              href={docs.dataProducts}
              target="_blank"
              rel="noreferrer"
              className="inline-flex items-center border-2 border-foreground/25 px-5 py-2.5 font-mono text-[11px] font-bold uppercase tracking-[0.18em] text-foreground transition-colors hover:border-foreground"
            >
              {s.ctaDocs}
            </a>
          </div>
        </div>

        <Enter className="min-w-0 lg:col-span-7">
          <figure className="overflow-hidden border-2 border-foreground/85 bg-card shadow-md">
            <div className="flex flex-wrap items-center justify-between gap-2 border-b-2 border-foreground/85 bg-[#0a0a0a] px-3.5 py-2 text-white">
              <Micro className="text-accent">{s.frameLabel}</Micro>
              <div className="flex flex-wrap items-center gap-1.5">
                {s.badges.map((badge) => (
                  <span
                    key={badge}
                    className="border border-white/25 bg-white/10 px-1.5 py-0.5 font-mono text-[9px] font-bold uppercase tracking-[0.12em] text-white/85"
                  >
                    {badge}
                  </span>
                ))}
              </div>
            </div>
            <img
              src="/marketing/data-products/storefront-overview.webp"
              alt={s.imageAlt}
              loading="lazy"
              decoding="async"
              className="block w-full bg-[#f5f5f5]"
            />
            <figcaption className="border-t border-foreground/15 bg-muted/40 px-4 py-2.5 font-mono text-[11px] leading-5 text-muted-foreground">
              {s.caption}
            </figcaption>
          </figure>
        </Enter>
      </div>
    </LandingSection>
  );
}
