import { getLandingCopy } from "@/content/landing";
import type { Locale } from "@/lib/locale";
import { withLocalePrefix } from "@/lib/locale";
import {
  LandingHead,
  LandingSection,
  Micro,
} from "@/components/landing/motifs";

/**
 * Real-world multi-group governance scenarios across industries and teams.
 */
export function Sectors({ locale }: { locale: Locale }) {
  const copy = getLandingCopy(locale);

  return (
    <LandingSection className="py-20 lg:py-28">
      <div aria-labelledby="sectors-title">
        <LandingHead
          id="sectors-title"
          mark={copy.sectors.marker}
          title={copy.sectors.title}
          lede={copy.sectors.lede}
        />

        <div className="mt-12">
          <div className="hidden grid-cols-[minmax(0,0.9fr)_minmax(0,1fr)_minmax(0,1.4fr)] gap-8 border-b-2 border-foreground/80 pb-2.5 lg:grid">
            <Micro className="text-muted-foreground">
              {copy.sectors.columns.sector}
            </Micro>
            <Micro className="text-muted-foreground">
              {copy.sectors.columns.data}
            </Micro>
            <Micro className="text-muted-foreground">
              {copy.sectors.columns.finds}
            </Micro>
          </div>

          <ul>
            {copy.sectors.rows.map((row) => (
              <li
                key={row.sector}
                className="grid gap-2 border-b border-foreground/20 py-5 lg:grid-cols-[minmax(0,0.9fr)_minmax(0,1fr)_minmax(0,1.4fr)] lg:items-baseline lg:gap-8"
              >
                <span className="font-sans text-base font-bold leading-snug text-foreground">
                  {row.sector}
                </span>
                <span className="text-sm leading-6 text-muted-foreground">
                  <Micro className="mr-2 lg:hidden">
                    {copy.sectors.columns.data}
                  </Micro>
                  {row.data}
                </span>
                <span className="text-sm leading-6 text-foreground/90">
                  <Micro className="mr-2 lg:hidden">
                    {copy.sectors.columns.finds}
                  </Micro>
                  {row.finds}
                </span>
              </li>
            ))}
          </ul>
        </div>

        <p className="mt-6 max-w-3xl text-sm text-muted-foreground">
          {copy.sectors.footnote}
        </p>

        {/* Prominent architecture comparison strip */}
        <div className="mt-14 border-t-2 border-foreground/80 pt-10">
          <div className="max-w-3xl space-y-2">
            <Micro className="text-accent-ink dark:text-accent">
              {copy.sectors.compareBox.marker}
            </Micro>
            <h3 className="font-hero text-3xl uppercase leading-[0.95] tracking-[0.01em] text-foreground sm:text-4xl">
              {copy.sectors.compareBox.title}
            </h3>
            <p className="text-sm leading-6 text-muted-foreground sm:text-base">
              {copy.sectors.compareBox.lede}
            </p>
          </div>

          <div className="mt-6 grid gap-4 md:grid-cols-2">
            {copy.sectors.compareBox.cards.map((card) => (
              <div
                key={card.href}
                className={
                  card.featured
                    ? "flex flex-col justify-between border-2 border-foreground bg-foreground p-6 text-background shadow-[4px_4px_0_0_var(--color-accent)]"
                    : "flex flex-col justify-between border-2 border-foreground/80 bg-card p-6 text-foreground"
                }
              >
                <div className="space-y-2.5">
                  <Micro
                    className={
                      card.featured
                        ? "text-accent"
                        : "text-muted-foreground"
                    }
                  >
                    {card.badge}
                  </Micro>
                  <h4 className="font-sans text-lg font-bold leading-snug">
                    {card.title}
                  </h4>
                  <p
                    className={
                      card.featured
                        ? "text-sm leading-6 text-background/80"
                        : "text-sm leading-6 text-muted-foreground"
                    }
                  >
                    {card.body}
                  </p>
                </div>

                <div className="mt-5 flex flex-wrap items-center gap-x-5 gap-y-2 pt-3 border-t border-current/15">
                  <a
                    href={`${withLocalePrefix(locale, card.href)}/`}
                    className={
                      card.featured
                        ? "inline-flex items-center bg-accent px-3 py-1.5 font-mono text-[11px] font-bold uppercase tracking-[0.14em] text-black transition-colors hover:bg-white"
                        : "font-mono text-[11px] font-bold uppercase tracking-[0.14em] text-accent-ink underline-offset-4 hover:underline dark:text-accent"
                    }
                  >
                    {card.cta} →
                  </a>
                  {"secondaryHref" in card && card.secondaryHref ? (
                    <a
                      href={`${withLocalePrefix(locale, card.secondaryHref)}/`}
                      className="font-mono text-[11px] font-bold uppercase tracking-[0.14em] text-background/85 underline underline-offset-4 hover:text-accent"
                    >
                      {card.secondaryLabel} →
                    </a>
                  ) : null}
                </div>
              </div>
            ))}
          </div>
        </div>

        <nav aria-label={copy.sectors.marker} className="mt-8 flex flex-wrap gap-x-6 gap-y-2.5">
          {copy.sectors.links.map((link) => (
            <a
              key={link.href}
              href={`${withLocalePrefix(locale, link.href)}/`}
              className="font-mono text-[11px] font-bold uppercase tracking-[0.14em] text-accent-ink underline-offset-4 hover:underline dark:text-accent"
            >
              {link.label} →
            </a>
          ))}
        </nav>
      </div>
    </LandingSection>
  );
}
