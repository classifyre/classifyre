import {
  AlertTriangle,
  Check,
  Database,
  Layers,
  ShieldCheck,
} from "lucide-react";

import {
  ExternalBuildPicture,
  LiveBuildPicture,
  exampleBuildSources,
} from "@workspace/ui/components/data-product-build-picture";
import { DockerRunBlock } from "@workspace/ui/components/docker-run";
import {
  HelmLogo,
  KubernetesLogo,
  OpenShiftLogo,
} from "@workspace/ui/components/brand-logos";

import {
  SAMPLE_ODCS_YAML,
  SAMPLE_ODPS_YAML,
  getDataProductsCopy,
} from "@site/src/content/data-products";
import type { Locale } from "@site/src/lib/locale";
import { withLocalePrefix } from "@site/src/lib/locale";
import {
  docs,
  helmInstallCommand,
  routes,
  softwareVersion,
} from "@site/src/lib/site";
import { ClosingBoard } from "@site/src/components/closing-board";
import { DataProductHeroVisual } from "@site/src/components/data-products/hero-visual";
import { OdpsPreview } from "@site/src/components/data-products/odps-preview";
import { ShareDemo } from "@site/src/components/demos/share-demo";
import { TrustVersioningDemo } from "@site/src/components/demos/trust-versioning-demo";
import { FaqList } from "@site/src/components/landing/faq";
import {
  Enter,
  ExhibitMark,
  LandingHead,
  LandingSection,
  Micro,
} from "@site/src/components/landing/motifs";

/**
 * Dedicated 8-section commercial landing page for `/data-products/` (EN) and
 * `/de/data-products/` (DE).
 *
 * SEO & GEO crawlability guarantee:
 * - All 5 Production Guarantees, both Bitol ODPS v1.1.0 & ODCS v3.2.0 YAML
 *   manifests (in native `<details>`), Honest Boundaries, and all 8 Buyer FAQs
 *   render in static semantic HTML so Google and `llms-rehype.ts` capture 100%
 *   of substantive copy verbatim.
 */
/** On the website every source is shown as scanned and well. */
const EXAMPLE_SOURCES = exampleBuildSources("ok");

export function DataProductsPage({ locale }: { locale: Locale }) {
  const copy = getDataProductsCopy(locale);
  const de = locale === "de";
  const home = withLocalePrefix(locale, routes.home);
  const homeHref = home === "/" ? "/" : `${home}/`;
  const getHref = `${withLocalePrefix(locale, routes.get)}/`;
  const supportHref = `${withLocalePrefix(locale, routes.support)}/`;

  return (
    <>
      <noscript>
        <style>
          {".cl-reveal{opacity:1 !important;transform:none !important}"}
        </style>
      </noscript>

      <main className="flex w-full flex-col">
        {/* ── Section 1: Hero (Dark Band) ─────────────────────────────── */}
        <section
          aria-labelledby="dp-hero-title"
          className="cl-bleed relative overflow-hidden bg-black text-white"
        >
          <ClosingBoard />
          <div className="relative mx-auto flex w-full max-w-7xl flex-col gap-10 px-4 py-12 sm:px-6 lg:gap-12 lg:px-10 lg:py-16">
            <nav aria-label="Breadcrumb" className="flex items-center gap-2">
              <a href={homeHref} className="group">
                <Micro className="text-white/55 transition-colors group-hover:text-accent">
                  Classifyre
                </Micro>
              </a>
              <Micro className="text-white/30">/</Micro>
              <Micro className="text-white/85">{copy.meta.breadcrumb}</Micro>
            </nav>

            <div className="max-w-4xl space-y-6">
              <ExhibitMark>{copy.hero.eyebrow}</ExhibitMark>
              <h1
                id="dp-hero-title"
                lang={locale}
                className="font-hero text-[clamp(3rem,6.8vw,5.4rem)] uppercase leading-[0.88] tracking-[0.01em] text-white"
              >
                {copy.hero.h1}
              </h1>
              <p className="max-w-3xl text-base leading-7 text-white/85 sm:text-lg sm:leading-8">
                {copy.hero.lede}
              </p>

              {/* Phase 1A Hero CTAs: Deploy + Docs + Jump to live interactive demo */}
              <div className="flex flex-wrap items-center gap-3 pt-1">
                <a
                  href={getHref}
                  className="inline-flex items-center border-2 border-accent bg-accent px-5 py-2.5 font-mono text-[11px] font-bold uppercase tracking-[0.18em] text-black transition-colors hover:border-white hover:bg-white"
                >
                  {copy.hero.ctaPrimary}
                </a>
                <a
                  href={docs.dataProducts}
                  target="_blank"
                  rel="noreferrer"
                  className="inline-flex items-center border-2 border-white/30 px-5 py-2.5 font-mono text-[11px] font-bold uppercase tracking-[0.18em] text-white transition-colors hover:border-accent hover:text-accent"
                >
                  {copy.hero.ctaSecondary}
                </a>
                <a
                  href="#two-ways"
                  className="inline-flex items-center px-2 py-2 font-mono text-[11px] font-bold uppercase tracking-[0.16em] text-white/75 underline-offset-4 transition-colors hover:text-accent hover:underline"
                >
                  {copy.hero.ctaDemo} ↓
                </a>
              </div>

              <ul className="flex flex-wrap gap-2 pt-1">
                {copy.hero.pillars.map((pillar) => (
                  <li
                    key={pillar}
                    className="border border-white/20 bg-white/[0.04] px-2.5 py-1"
                  >
                    <Micro className="text-white/80">{pillar}</Micro>
                  </li>
                ))}
              </ul>
            </div>

            <DataProductHeroVisual locale={locale} />
          </div>
        </section>

        {/* ── Section 2: Problem Strip (Paper Band) ───────────────────── */}
        <LandingSection className="py-16 lg:py-24">
          <div aria-labelledby="dp-problem-title">
            <LandingHead
              id="dp-problem-title"
              mark={copy.problem.marker}
              title={copy.problem.title}
              lede={copy.problem.lede}
            />

            <ol className="mt-10 grid gap-6 md:grid-cols-3">
              {copy.problem.cards.map((card, index) => (
                <Enter key={card.num} as="li" delayMs={index * 70}>
                  <article className="flex h-full flex-col border-2 border-foreground/85 bg-card p-6">
                    <span className="font-hero text-4xl leading-none text-accent-ink dark:text-accent">
                      {card.num}
                    </span>
                    <h3 className="mt-4 font-sans text-lg font-bold leading-snug text-foreground">
                      {card.title}
                    </h3>
                    <p className="mt-2 text-sm leading-6 text-muted-foreground">
                      {card.body}
                    </p>
                  </article>
                </Enter>
              ))}
            </ol>
          </div>
        </LandingSection>

        {/* ── Section 3: Two Ways to Build (Dark Band) ────────────────── */}
        <section
          id="two-ways"
          aria-labelledby="dp-two-ways-title"
          className="cl-bleed relative overflow-hidden bg-black py-16 text-white lg:py-24"
        >
          <div className="landing-grid absolute inset-0 opacity-[0.08]" />
          <div className="relative mx-auto w-full max-w-7xl px-4 sm:px-6 lg:px-10">
            <LandingHead
              id="dp-two-ways-title"
              mark={copy.twoWays.marker}
              title={copy.twoWays.title}
              lede={copy.twoWays.lede}
              tone="dark"
            />

            <div className="mt-10 grid gap-6">
              {[
                {
                  block: copy.twoWays.liveSql,
                  Icon: Database,
                  accent: true,
                  picture: (
                    <LiveBuildPicture
                      labels={copy.twoWays.picture}
                      sources={EXAMPLE_SOURCES}
                    />
                  ),
                },
                {
                  block: copy.twoWays.external,
                  Icon: Layers,
                  accent: false,
                  picture: (
                    <ExternalBuildPicture labels={copy.twoWays.picture} />
                  ),
                },
              ].map(({ block, Icon, accent, picture }) => (
                <article
                  key={block.badge}
                  className={
                    accent
                      ? "grid border-2 border-accent bg-white/[0.04] lg:grid-cols-[minmax(0,1.35fr)_minmax(0,1fr)]"
                      : "grid border-2 border-white/25 bg-white/[0.02] lg:grid-cols-[minmax(0,1.35fr)_minmax(0,1fr)]"
                  }
                >
                  {/* The way data reaches readers, drawn the way the app draws it. */}
                  <div className="dark hidden items-center justify-center border-b-2 border-white/15 px-6 py-10 sm:flex lg:border-b-0 lg:border-r-2">
                    {picture}
                  </div>
                  <div className="flex flex-col p-6 lg:p-8">
                    <div className="flex items-center gap-2.5">
                      <span className="flex size-8 shrink-0 items-center justify-center bg-accent text-black">
                        <Icon
                          className="size-4"
                          strokeWidth={2.2}
                          aria-hidden="true"
                        />
                      </span>
                      <Micro className="text-accent">{block.badge}</Micro>
                    </div>
                    <h3 className="mt-4 font-sans text-xl font-bold leading-snug text-white">
                      {block.title}
                    </h3>
                    <p className="mt-2.5 text-sm leading-7 text-white/80">
                      {block.summary}
                    </p>
                    <ul className="mt-5 space-y-2.5 border-t border-white/15 pt-4">
                      {block.bullets.map((bullet) => (
                        <li
                          key={bullet}
                          className="flex items-start gap-2.5 text-sm leading-6 text-white/80"
                        >
                          <span
                            aria-hidden="true"
                            className="mt-1 inline-flex size-4 shrink-0 items-center justify-center bg-accent text-black"
                          >
                            <Check className="size-3" strokeWidth={2.8} />
                          </span>
                          <span>{bullet}</span>
                        </li>
                      ))}
                    </ul>
                  </div>
                </article>
              ))}
            </div>

            {/* Interactive 2-mode demo directly beneath comparison */}
            <div className="mt-10">
              <ShareDemo locale={locale} caption={copy.twoWays.demoCaption} />
            </div>
          </div>
        </section>

        {/* ── Section 4: The 5 Production Guarantees (Paper Band) ─────── */}
        <LandingSection className="py-16 lg:py-24">
          <div aria-labelledby="dp-guarantees-title">
            <LandingHead
              id="dp-guarantees-title"
              mark={copy.guarantees.marker}
              title={copy.guarantees.title}
              lede={copy.guarantees.lede}
            />

            <div className="mt-12 grid gap-10 lg:grid-cols-12 lg:gap-12">
              {/* Sticky quick-jump index (desktop) — all 5 guarantees remain rendered in semantic DOM */}
              <aside className="hidden lg:col-span-3 lg:block">
                <nav
                  aria-label={copy.guarantees.jumpLabel}
                  className="sticky top-24 space-y-2 border-l-2 border-foreground/20 pl-4"
                >
                  <Micro className="text-muted-foreground">
                    {copy.guarantees.jumpLabel}
                  </Micro>
                  <ol className="mt-3 space-y-2">
                    {copy.guarantees.items.map((item) => (
                      <li key={item.id}>
                        <a
                          href={`#guarantee-${item.id}`}
                          className="group flex items-baseline gap-2.5 py-1 text-sm font-semibold text-foreground/75 transition-colors hover:text-foreground"
                        >
                          <span className="font-mono text-[11px] font-bold text-accent-ink dark:text-accent">
                            {item.num}
                          </span>
                          <span className="group-hover:underline group-hover:underline-offset-4">
                            {item.short}
                          </span>
                        </a>
                      </li>
                    ))}
                  </ol>
                </nav>
              </aside>

              {/* All 5 guarantees rendered sequentially in semantic DOM */}
              <div className="min-w-0 space-y-16 lg:col-span-9 lg:space-y-20">
                {copy.guarantees.items.map((item) => (
                  <article
                    key={item.id}
                    id={`guarantee-${item.id}`}
                    className="scroll-mt-24 border-t-2 border-foreground/80 pt-8 first:border-t-0 first:pt-0"
                  >
                    <div className="flex items-baseline gap-3">
                      <span className="font-hero text-4xl leading-none text-accent-ink dark:text-accent">
                        {item.num}
                      </span>
                      <Micro className="text-muted-foreground">
                        {item.short}
                      </Micro>
                    </div>
                    <h3 className="mt-3 font-sans text-xl font-bold leading-snug text-foreground sm:text-2xl">
                      {item.title}
                    </h3>
                    <p className="mt-3 max-w-3xl text-base leading-7 text-foreground/90">
                      {item.summary}
                    </p>
                    <ul className="mt-4 space-y-2.5">
                      {item.bullets.map((bullet) => (
                        <li
                          key={bullet}
                          className="flex items-start gap-2.5 text-sm leading-6 text-muted-foreground"
                        >
                          <span
                            aria-hidden="true"
                            className="mt-1 inline-flex size-4 shrink-0 items-center justify-center bg-accent text-black"
                          >
                            <Check className="size-3" strokeWidth={2.8} />
                          </span>
                          <span>{bullet}</span>
                        </li>
                      ))}
                    </ul>

                    {/* Guarantee visual: interactive TrustVersioningDemo + real UI screenshot */}
                    {item.kind === "demo-plus-shot" ? (
                      <div className="mt-6 space-y-5">
                        <div className="bg-black p-3 pb-5 sm:p-4 sm:pb-6">
                          <TrustVersioningDemo
                            locale={locale}
                            mode={item.demoMode}
                            caption={item.demoCaption}
                          />
                        </div>
                        <figure className="overflow-hidden border-2 border-foreground/80 bg-card shadow-sm">
                          <div className="bg-[#f5f5f5] p-3 sm:p-4">
                            <img
                              src={item.imageSrc}
                              alt={item.imageAlt}
                              loading="lazy"
                              decoding="async"
                              className={
                                item.id === "certification"
                                  ? "mx-auto block w-full max-w-lg rounded border border-black/15 shadow-xs"
                                  : "block w-full"
                              }
                            />
                          </div>
                          <figcaption className="border-t border-foreground/15 bg-muted/40 px-4 py-2.5 font-mono text-[11px] leading-5 text-muted-foreground">
                            {item.caption}
                          </figcaption>
                        </figure>
                      </div>
                    ) : (
                      <figure className="mt-6 overflow-hidden border-2 border-foreground/80 bg-card shadow-sm">
                        <div className="bg-[#f5f5f5] p-3 sm:p-4">
                          <img
                            src={item.imageSrc}
                            alt={item.imageAlt}
                            loading="lazy"
                            decoding="async"
                            className={
                              item.id === "ai-mcp"
                                ? "mx-auto block w-full max-w-xl rounded border border-black/15 shadow-xs"
                                : "block w-full"
                            }
                          />
                        </div>
                        <figcaption className="border-t border-foreground/15 bg-muted/40 px-4 py-2.5 font-mono text-[11px] leading-5 text-muted-foreground">
                          {item.caption}
                        </figcaption>
                      </figure>
                    )}
                  </article>
                ))}
              </div>
            </div>
          </div>
        </LandingSection>

        {/* ── Section 5: Idea to Certified 4-Step Flow (Muted Band) ───── */}
        <section
          aria-labelledby="dp-lifecycle-title"
          className="cl-bleed border-y-2 border-foreground/15 bg-muted/30 py-16 lg:py-24"
        >
          <div className="mx-auto w-full max-w-7xl px-4 sm:px-6 lg:px-10">
            <LandingHead
              id="dp-lifecycle-title"
              mark={copy.lifecycle.marker}
              title={copy.lifecycle.title}
              lede={copy.lifecycle.lede}
            />

            <ol className="mt-10 grid gap-5 sm:grid-cols-2 lg:grid-cols-4">
              {copy.lifecycle.steps.map((st, idx) => (
                <Enter key={st.num} as="li" delayMs={idx * 60}>
                  <div className="flex h-full flex-col border-2 border-foreground/80 bg-background p-5">
                    <span className="font-hero text-4xl leading-none text-accent-ink dark:text-accent">
                      {st.num}
                    </span>
                    <h3 className="mt-3 font-sans text-lg font-bold text-foreground">
                      {st.title}
                    </h3>
                    <p className="mt-2 text-sm leading-6 text-muted-foreground">
                      {st.body}
                    </p>
                  </div>
                </Enter>
              ))}
            </ol>

            <figure className="mt-10 overflow-hidden border-2 border-foreground/85 bg-card shadow-sm">
              <img
                src="/marketing/data-products/storefront-overview.webp"
                alt={copy.lifecycle.imageAlt}
                loading="lazy"
                decoding="async"
                className="block w-full bg-[#f5f5f5]"
              />
              <figcaption className="border-t border-foreground/15 bg-muted/40 px-4 py-2.5 font-mono text-[11px] leading-5 text-muted-foreground">
                {copy.lifecycle.caption}
              </figcaption>
            </figure>
          </div>
        </section>

        {/* ── Section 6: Open Standards & Zero Lock-In (Dark Band) ────── */}
        <section
          id="open-standards"
          aria-labelledby="dp-standards-title"
          className="cl-bleed relative overflow-hidden bg-black py-16 text-white lg:py-24"
        >
          <div className="landing-grid absolute inset-0 opacity-[0.08]" />
          <div className="relative mx-auto w-full max-w-7xl px-4 sm:px-6 lg:px-10">
            <LandingHead
              id="dp-standards-title"
              mark={copy.standards.marker}
              title={copy.standards.title}
              lede={copy.standards.lede}
              tone="dark"
            />

            {/* 2026 Linux Foundation / Bitol institutional adoption proof */}
            <dl className="mt-8 grid gap-4 sm:grid-cols-3">
              {copy.standards.proof.map((item) => (
                <div
                  key={item.stat}
                  className="border border-white/20 bg-white/[0.04] p-4"
                >
                  <dt className="font-hero text-3xl uppercase leading-none tracking-[0.02em] text-accent">
                    {item.stat}
                  </dt>
                  <dd className="mt-2 font-mono text-[11px] font-bold uppercase tracking-[0.14em] text-white">
                    {item.label}
                  </dd>
                  <dd className="mt-1.5 text-xs leading-5 text-white/75">
                    {item.detail}
                  </dd>
                </div>
              ))}
            </dl>

            <div className="mt-10 grid gap-8 lg:grid-cols-12">
              <div className="min-w-0 lg:col-span-7">
                <OdpsPreview
                  locale={locale}
                  badge={copy.standards.badge}
                  odpsTitle={copy.standards.odpsTitle}
                  odpsSummary={copy.standards.odpsSummary}
                  odpsYaml={SAMPLE_ODPS_YAML}
                  odcsTitle={copy.standards.odcsTitle}
                  odcsSummary={copy.standards.odcsSummary}
                  odcsYaml={SAMPLE_ODCS_YAML}
                />
              </div>

              <div className="flex min-w-0 flex-col justify-between gap-6 lg:col-span-5">
                <div className="space-y-4 border-2 border-white/20 bg-white/[0.03] p-6">
                  <div className="flex items-center gap-2 text-accent">
                    <ShieldCheck className="size-4" aria-hidden="true" />
                    <Micro className="text-accent">
                      Apache-2.0 · Linux Foundation Bitol
                    </Micro>
                  </div>
                  <ul className="space-y-3">
                    {copy.standards.highlights.map((item) => (
                      <li
                        key={item}
                        className="flex items-start gap-2.5 text-sm leading-6 text-white/85"
                      >
                        <span
                          aria-hidden="true"
                          className="mt-1 inline-flex size-4 shrink-0 items-center justify-center bg-accent text-black"
                        >
                          <Check className="size-3" strokeWidth={2.8} />
                        </span>
                        <span>{item}</span>
                      </li>
                    ))}
                  </ul>
                  <div className="pt-2">
                    <a
                      href={docs.dataProductsStandards}
                      target="_blank"
                      rel="noreferrer"
                      className="font-mono text-[10.5px] font-bold uppercase tracking-[0.16em] text-accent underline-offset-4 hover:underline"
                    >
                      {copy.standards.docsStandardsCta} →
                    </a>
                  </div>
                </div>

                {/* Compact Docker / Helm self-hosted deploy box */}
                <div
                  id="run-it"
                  className="space-y-4 border-2 border-accent/60 bg-white/[0.03] p-5"
                >
                  <p className="font-sans text-base font-bold text-white">
                    {copy.standards.deployTitle}
                  </p>
                  <DockerRunBlock
                    tag={softwareVersion}
                    tone="dark"
                    label="Docker"
                  />
                  <div className="flex flex-wrap items-center gap-4 pt-1 font-mono text-[10.5px] font-bold uppercase tracking-[0.14em]">
                    <a
                      href={getHref}
                      className="text-accent underline-offset-4 hover:underline"
                    >
                      {copy.standards.deployCta} →
                    </a>
                    <a
                      href={docs.kubernetes}
                      target="_blank"
                      rel="noreferrer"
                      className="inline-flex items-center gap-1.5 text-white/75 hover:text-accent"
                    >
                      <KubernetesLogo className="size-3.5" aria-hidden="true" />
                      Kubernetes
                    </a>
                    <a
                      href={docs.openshift}
                      target="_blank"
                      rel="noreferrer"
                      className="inline-flex items-center gap-1.5 text-white/75 hover:text-accent"
                    >
                      <OpenShiftLogo className="size-3.5" aria-hidden="true" />
                      OpenShift
                    </a>
                    <span className="inline-flex items-center gap-1.5 text-white/55">
                      <HelmLogo className="size-3.5" aria-hidden="true" />
                      {helmInstallCommand.length > 0 ? "Helm" : "Helm"}
                    </span>
                  </div>
                </div>
              </div>
            </div>
          </div>
        </section>

        {/* ── Section 6B: Runtime-Enforced vs. Metadata-Only Comparison ── */}
        <section
          id="comparison"
          aria-labelledby="dp-comparison-title"
          className="cl-bleed border-b-2 border-foreground/15 bg-muted/25 py-16 lg:py-24"
        >
          <div className="mx-auto w-full max-w-7xl px-4 sm:px-6 lg:px-10">
            <LandingHead
              id="dp-comparison-title"
              mark={copy.comparison.marker}
              title={copy.comparison.title}
              lede={copy.comparison.lede}
            />

            <div className="mt-8 flex flex-wrap items-center gap-x-6 gap-y-2 font-mono text-[11px] text-muted-foreground">
              <span className="inline-flex items-center gap-2">
                <span
                  aria-hidden="true"
                  className="inline-block size-2.5 rounded-full border border-black bg-accent dark:border-accent"
                />
                {copy.comparison.legend.full}
              </span>
              <span className="inline-flex items-center gap-2">
                <span
                  aria-hidden="true"
                  className="inline-block size-2.5 rounded-full border-2 border-foreground/60 bg-foreground/20"
                />
                {copy.comparison.legend.partial}
              </span>
              <span className="inline-flex items-center gap-2">
                <span
                  aria-hidden="true"
                  className="inline-block size-2.5 rounded-full border border-foreground/30 bg-transparent"
                />
                {copy.comparison.legend.missing}
              </span>
            </div>

            <div className="mt-5 overflow-x-auto border-2 border-foreground/85 bg-card">
              <table className="w-full min-w-[760px] border-collapse text-left text-sm">
                <thead>
                  <tr className="border-b-2 border-foreground/85 bg-muted/50">
                    {copy.comparison.columns.map((col, idx) => (
                      <th
                        key={col}
                        scope="col"
                        className={
                          idx === 0
                            ? "px-4 py-3 font-mono text-[11px] font-bold uppercase tracking-[0.14em] text-foreground"
                            : "px-3.5 py-3 font-mono text-[11px] font-bold uppercase tracking-[0.12em] text-muted-foreground"
                        }
                      >
                        {col}
                      </th>
                    ))}
                  </tr>
                </thead>
                <tbody>
                  {copy.comparison.rows.map((row) => (
                    <tr
                      key={row.vendor}
                      className={
                        row.highlight
                          ? "border-b-2 border-foreground/80 bg-accent/15 dark:bg-accent/10"
                          : "border-b border-foreground/15 last:border-b-0"
                      }
                    >
                      <th scope="row" className="px-4 py-3.5 align-top">
                        <div className="font-sans text-sm font-bold text-foreground">
                          {row.vendor}
                        </div>
                        <div className="mt-0.5 text-xs font-normal text-muted-foreground">
                          {row.subtitle}
                        </div>
                      </th>
                      {row.cells.map((cell, cellIdx) => (
                        <td
                          key={`${row.vendor}-${cellIdx}`}
                          className="px-3.5 py-3.5 align-top"
                        >
                          <span className="inline-flex items-start gap-2">
                            <span
                              aria-hidden="true"
                              className={
                                cell.level === "full"
                                  ? "mt-1.5 inline-block size-2.5 shrink-0 rounded-full border border-black bg-accent dark:border-accent"
                                  : cell.level === "partial"
                                    ? "mt-1.5 inline-block size-2.5 shrink-0 rounded-full border-2 border-foreground/60 bg-foreground/20"
                                    : "mt-1.5 inline-block size-2.5 shrink-0 rounded-full border border-foreground/30 bg-transparent"
                              }
                            />
                            <span
                              className={
                                row.highlight
                                  ? "font-mono text-xs font-semibold leading-5 text-foreground"
                                  : cell.level === "missing"
                                    ? "font-mono text-xs leading-5 text-muted-foreground/75"
                                    : "font-mono text-xs leading-5 text-foreground/85"
                              }
                            >
                              {cell.label}
                            </span>
                          </span>
                        </td>
                      ))}
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>

            <div className="mt-5 flex flex-wrap items-center justify-between gap-4">
              <p className="max-w-3xl text-xs leading-5 text-muted-foreground">
                {copy.comparison.footnote}
              </p>
              <div className="flex flex-wrap gap-5">
                {copy.comparison.links.map((link) => (
                  <a
                    key={link.href}
                    href={link.href}
                    className="font-mono text-[11px] font-bold uppercase tracking-[0.14em] text-accent-ink underline-offset-4 hover:underline dark:text-accent"
                  >
                    {link.label} →
                  </a>
                ))}
              </div>
            </div>
          </div>
        </section>

        {/* ── Section 7: Honest Boundaries (Paper Band) ───────────────── */}
        <LandingSection className="py-16 lg:py-24">
          <div aria-labelledby="dp-boundaries-title">
            <LandingHead
              id="dp-boundaries-title"
              mark={copy.boundaries.marker}
              title={copy.boundaries.title}
              lede={copy.boundaries.lede}
            />

            <ul className="mt-10 grid gap-6 md:grid-cols-2">
              {copy.boundaries.items.map((item) => (
                <li
                  key={item.title}
                  className="border-2 border-foreground/25 bg-card p-6"
                >
                  <div className="flex items-start gap-3">
                    <span
                      aria-hidden="true"
                      className="mt-0.5 flex size-6 shrink-0 items-center justify-center border border-foreground/40 text-foreground"
                    >
                      <AlertTriangle className="size-3.5" />
                    </span>
                    <div>
                      <h3 className="font-sans text-base font-bold leading-snug text-foreground">
                        {item.title}
                      </h3>
                      <p className="mt-2 text-sm leading-6 text-muted-foreground">
                        {item.body}
                      </p>
                    </div>
                  </div>
                </li>
              ))}
            </ul>
          </div>
        </LandingSection>

        {/* ── Section 8: Buyer FAQ + Closing CTA (Muted Band) ─────────── */}
        <section
          aria-labelledby="dp-faq-title"
          className="cl-bleed border-t-2 border-foreground/15 bg-muted/25 py-16 lg:py-24"
        >
          <div className="mx-auto w-full max-w-7xl px-4 sm:px-6 lg:px-10">
            <FaqList
              id="dp-faq-title"
              mark={copy.faq.marker}
              title={copy.faq.title}
              lede={copy.faq.lede}
              items={copy.faq.items}
              locale={locale}
            />

            {/* Closing conversion strip */}
            <div className="mt-16 border-2 border-black bg-black p-8 text-white dark:border-accent sm:p-10">
              <Micro className="text-accent">{copy.bottomCta.marker}</Micro>
              <h2 className="mt-3 max-w-2xl font-serif text-2xl font-black uppercase leading-tight tracking-[0.03em] text-white sm:text-3xl">
                {copy.bottomCta.title}
              </h2>
              <p className="mt-3 max-w-2xl text-sm leading-7 text-white/80 sm:text-base">
                {copy.bottomCta.lede}
              </p>
              <div className="mt-6 flex flex-wrap items-center gap-3">
                <a
                  href={getHref}
                  className="inline-flex items-center border-2 border-accent bg-accent px-5 py-2.5 font-mono text-[11px] font-bold uppercase tracking-[0.18em] text-black transition-colors hover:border-white hover:bg-white"
                >
                  {copy.bottomCta.primary}
                </a>
                <a
                  href={docs.dataProducts}
                  target="_blank"
                  rel="noreferrer"
                  className="inline-flex items-center border-2 border-white/30 px-5 py-2.5 font-mono text-[11px] font-bold uppercase tracking-[0.18em] text-white transition-colors hover:border-accent hover:text-accent"
                >
                  {copy.bottomCta.secondary}
                </a>
                <a
                  href={supportHref}
                  className="inline-flex items-center px-2 py-2 font-mono text-[11px] font-bold uppercase tracking-[0.16em] text-white/75 underline-offset-4 transition-colors hover:text-accent hover:underline"
                >
                  {copy.bottomCta.tertiary} {de ? "→" : "→"}
                </a>
              </div>
            </div>
          </div>
        </section>
      </main>
    </>
  );
}
