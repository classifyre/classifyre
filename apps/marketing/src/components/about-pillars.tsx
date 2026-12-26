import { getPillars } from "@site/src/content/pillars";
import type { Locale } from "@site/src/lib/locale";
import {
  Marker,
  SectionHead,
  SectionShell,
} from "@site/src/components/page-kit";
import { Reveal } from "@site/src/components/reveal";

/**
 * End-to-end platform pillars on the About page — aligned with the homepage
 * governance flow (Integrate & Detect → Group Access → Multi-Level Masking →
 * SQL & BI → Data Products → Audit & Quality).
 */

export function AboutPillars({ locale }: { locale: Locale }) {
  const copy = getPillars(locale);
  return (
    <section aria-labelledby="what-title">
      <SectionShell tone="plain">
        <div className="space-y-8">
          <SectionHead
            id="what-title"
            marker={copy.marker}
            title={copy.title}
            lede={copy.lede}
          />
          <ol className="grid gap-4 lg:grid-cols-2">
            {copy.pillars.map((pillar, index) => (
              <Reveal
                key={pillar.marker}
                as="li"
                delayMs={index * 60}
                className="h-full"
              >
                <div className="flex h-full flex-col items-start gap-3 rounded-xl border border-foreground/15 bg-card p-6 shadow-xs transition-colors hover:border-foreground/30 dark:border-white/12 dark:hover:border-white/25">
                  <Marker label={pillar.marker} />
                  <h3 className="font-sans text-lg font-bold leading-snug text-foreground">
                    {pillar.title}
                  </h3>
                  <p className="text-sm leading-6 text-muted-foreground">
                    {pillar.body}
                  </p>
                  <div className="mt-auto pt-2">
                    <a
                      href={pillar.href}
                      {...(pillar.href.startsWith("http")
                        ? { target: "_blank", rel: "noreferrer" }
                        : {})}
                      className="font-mono text-[11px] uppercase tracking-[0.12em] text-muted-foreground underline-offset-4 hover:text-accent-foreground hover:underline dark:hover:text-accent"
                    >
                      {pillar.hrefLabel} →
                    </a>
                  </div>
                </div>
              </Reveal>
            ))}
          </ol>
        </div>
      </SectionShell>
    </section>
  );
}
