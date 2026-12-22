import type { CSSProperties } from "react";

import { getLandingCopy } from "@site/src/content/landing";
import { leagueWidth } from "@site/src/lib/league-gothic";
import type { Locale } from "@site/src/lib/locale";
import { withLocalePrefix } from "@site/src/lib/locale";
import { routes, showcaseUrlFor } from "@site/src/lib/site";
import { Opening } from "@site/src/components/poster/opening";
import { SlabButton } from "@site/src/components/poster/slab-button";

/**
 * The first screen: what this is, two buttons, and the three-panel picture of
 * how it works, all within one window height. The facts follow under it.
 */
export function Hero({ locale }: { locale: Locale }) {
  const copy = getLandingCopy(locale);
  const { what, where } = copy.opening;

  return (
    <section aria-labelledby="hero-title" className="cl-bleed po-hero">
      <div className="po-first">
        <div className="po-top">
          <h1
            id="hero-title"
            style={
              {
                "--em": Math.max(
                  leagueWidth(what.toUpperCase()),
                  leagueWidth(where.toUpperCase()),
                ).toFixed(3),
              } as CSSProperties
            }
          >
            <span>{what}</span> <span>{where}</span>
          </h1>
          <div className="po-actions">
            <SlabButton href={`${withLocalePrefix(locale, routes.get)}/`}>
              {copy.hero.ctaPrimary}
            </SlabButton>
            <SlabButton href={showcaseUrlFor(locale)} tone="line" external>
              {copy.hero.ctaShowcase}
            </SlabButton>
          </div>
        </div>
        <Opening locale={locale} />
      </div>

      <div className="po-facts">
        <ul>
          {copy.hero.proofBar.map((item) => (
            <li key={item.label}>{item.value}</li>
          ))}
        </ul>
      </div>
    </section>
  );
}
