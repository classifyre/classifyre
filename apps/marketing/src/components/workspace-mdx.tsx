import type { ReactNode } from "react";
import Link from "@docusaurus/Link";
import { ArrowUpRight, ExternalLink, Lock, Mail, Terminal } from "lucide-react";

import { cn } from "@workspace/ui/lib/utils";
import {
  MascotPose,
  type MascotPoseName,
} from "@site/src/components/mascot-pose";
import type { Locale } from "@site/src/lib/locale";
import { safeJsonLdStringify } from "@site/src/lib/seo";

const SHOWCASE_ORIGIN = "https://showcase.classifyre.com";
const CONTACT_EMAIL = "contact@classifyre.com";

export type QuickLink = {
  label: string;
  path: string;
};

export type FaqItem = {
  question: string;
  answer: string;
};

/**
 * Executive briefing dossier at the top of every showcase workspace page.
 * Built for both C-level skimmers and AI answer engines (clear semantic dl/dt/dd).
 */
export function WorkspaceDossier({
  locale = "en",
  slug,
  question,
  speaksTo,
  systems,
  people,
  proves,
  angle,
  quickLinks = [],
}: {
  locale?: Locale;
  slug: string;
  question: string;
  speaksTo: string;
  systems: string[];
  people?: string[];
  proves: string;
  angle?: string;
  quickLinks?: QuickLink[];
}) {
  const de = locale === "de";
  return (
    <section
      aria-label={de ? "Workspace-Steckbrief" : "Workspace brief"}
      className="not-prose my-8 overflow-hidden rounded-[6px] border-2 border-foreground/85 bg-card shadow-[5px_5px_0_0_#0a0a0a] dark:border-white/25 dark:shadow-[5px_5px_0_0_#b7ff00]"
    >
      <div className="flex flex-wrap items-center justify-between gap-3 border-b-2 border-foreground/85 bg-[#0a0a0a] px-5 py-3 text-white dark:border-white/20">
        <div className="flex items-center gap-2.5">
          <span className="inline-flex items-center gap-1.5 bg-[#b7ff00] px-2 py-0.5 font-mono text-[10px] font-bold uppercase tracking-[0.16em] text-black">
            {de ? "Auf einen Blick" : "Executive brief"}
          </span>
          <span className="font-mono text-[11px] text-white/75">
            showcase.classifyre.com/{slug}
          </span>
        </div>
        <span className="inline-flex items-center gap-1.5 font-mono text-[10px] uppercase tracking-[0.14em] text-white/70">
          <Lock className="size-3 text-[#b7ff00]" aria-hidden="true" />
          {de
            ? "Pausiert & Read-Only · Kein Konto nötig"
            : "Paused & read-only · No account needed"}
        </span>
      </div>

      <div className="space-y-5 p-5 sm:p-6">
        {angle ? (
          <p className="border-l-4 border-[#b7ff00] bg-muted/60 px-4 py-2.5 font-serif text-base font-black uppercase tracking-[0.02em] text-foreground dark:bg-white/5 sm:text-lg">
            “{angle}”
          </p>
        ) : null}

        <dl className="grid grid-cols-1 gap-4 sm:grid-cols-2">
          <div className="space-y-1">
            <dt className="font-mono text-[10px] font-bold uppercase tracking-[0.16em] text-accent-ink dark:text-[#b7ff00]">
              {de ? "Frage, die es beantwortet" : "Question it answers"}
            </dt>
            <dd className="m-0 text-sm font-semibold leading-6 text-foreground">
              {question}
            </dd>
          </div>

          <div className="space-y-1">
            <dt className="font-mono text-[10px] font-bold uppercase tracking-[0.16em] text-accent-ink dark:text-[#b7ff00]">
              {de ? "Spricht an" : "Speaks to"}
            </dt>
            <dd className="m-0 text-sm leading-6 text-foreground/90">
              {speaksTo}
            </dd>
          </div>

          <div className="space-y-1.5 sm:col-span-2">
            <dt className="font-mono text-[10px] font-bold uppercase tracking-[0.16em] text-accent-ink dark:text-[#b7ff00]">
              {de ? "Verbundene Systeme" : "Connected systems"}
            </dt>
            <dd className="m-0 flex flex-wrap gap-1.5">
              {systems.map((sys) => (
                <span
                  key={sys}
                  className="rounded-[3px] border border-foreground/20 bg-muted px-2.5 py-0.5 font-mono text-xs font-semibold text-foreground dark:border-white/20 dark:bg-white/5"
                >
                  {sys}
                </span>
              ))}
            </dd>
          </div>

          {people && people.length > 0 ? (
            <div className="space-y-1 sm:col-span-2">
              <dt className="font-mono text-[10px] font-bold uppercase tracking-[0.16em] text-accent-ink dark:text-[#b7ff00]">
                {de
                  ? "Rollen in diesem Setup"
                  : "People & roles in this setup"}
              </dt>
              <dd className="m-0 text-sm leading-6 text-muted-foreground">
                {people.join(" · ")}
              </dd>
            </div>
          ) : null}

          <div className="space-y-1 sm:col-span-2">
            <dt className="font-mono text-[10px] font-bold uppercase tracking-[0.16em] text-accent-ink dark:text-[#b7ff00]">
              {de ? "Was dieser Workspace beweist" : "What it proves"}
            </dt>
            <dd className="m-0 text-sm leading-6 text-foreground">
              {proves}
            </dd>
          </div>
        </dl>

        {quickLinks.length > 0 ? (
          <div className="border-t border-foreground/15 pt-4 dark:border-white/15">
            <p className="mb-2.5 font-mono text-[10px] font-bold uppercase tracking-[0.16em] text-muted-foreground">
              {de
                ? "Direkt im Live-Workspace öffnen:"
                : "Jump straight into the live workspace:"}
            </p>
            <div className="flex flex-wrap gap-2">
              {quickLinks.map((ql) => (
                <a
                  key={ql.path}
                  href={`${SHOWCASE_ORIGIN}${ql.path}`}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="inline-flex items-center gap-1.5 rounded-[4px] border-2 border-foreground/25 bg-background px-3 py-1.5 font-mono text-[11px] font-bold text-foreground no-underline transition-colors hover:border-black hover:bg-[#b7ff00] hover:text-black dark:border-white/20 dark:hover:border-[#b7ff00]"
                >
                  {ql.label}
                  <ArrowUpRight className="size-3.5" aria-hidden="true" />
                </a>
              ))}
            </div>
          </div>
        ) : null}
      </div>
    </section>
  );
}

/**
 * Framed live product screenshot captured from showcase.classifyre.com,
 * with a clickable workspace path bar so readers can open the exact screen.
 */
export function WorkspaceScreen({
  src,
  alt,
  caption,
  livePath,
  locale = "en",
}: {
  src: string;
  alt: string;
  caption: string;
  livePath: string;
  locale?: Locale;
}) {
  const de = locale === "de";
  const href = `${SHOWCASE_ORIGIN}${livePath}`;
  return (
    <figure className="not-prose my-8 overflow-hidden rounded-[6px] border-2 border-foreground/85 bg-card shadow-[4px_4px_0_0_#0a0a0a] dark:border-white/25 dark:shadow-[4px_4px_0_0_rgba(183,255,0,0.45)]">
      <div className="flex items-center justify-between gap-3 border-b-2 border-foreground/85 bg-[#0a0a0a] px-4 py-2 text-white dark:border-white/20">
        <div className="flex min-w-0 items-center gap-2">
          <span className="size-2 shrink-0 rounded-full bg-[#b7ff00]" />
          <span className="truncate font-mono text-[11px] text-white/80">
            showcase.classifyre.com{livePath}
          </span>
        </div>
        <a
          href={href}
          target="_blank"
          rel="noopener noreferrer"
          className="inline-flex shrink-0 items-center gap-1 font-mono text-[10px] font-bold uppercase tracking-[0.14em] text-[#b7ff00] no-underline hover:underline"
        >
          {de ? "Live öffnen" : "Open live"}
          <ExternalLink className="size-3" aria-hidden="true" />
        </a>
      </div>

      <div className="bg-[#f5f5f5]">
        <img
          src={src}
          alt={alt}
          width={1440}
          height={900}
          loading="lazy"
          decoding="async"
          className="block h-auto w-full border-0"
        />
      </div>

      <figcaption className="border-t border-foreground/12 bg-muted/40 px-4 py-3 text-xs leading-5 text-muted-foreground dark:border-white/12">
        {caption}
      </figcaption>
    </figure>
  );
}

/**
 * Editorial callout with optional Mr. Fyre pose for key takeaways,
 * architectural mechanisms, or honest boundaries.
 */
export function WorkspaceCallout({
  eyebrow,
  title,
  pose,
  poseAlt,
  tone = "accent",
  children,
}: {
  eyebrow: string;
  title: string;
  pose?: MascotPoseName;
  poseAlt?: string;
  tone?: "accent" | "boundary" | "dark";
  children: ReactNode;
}) {
  return (
    <aside
      className={cn(
        "not-prose my-8 overflow-hidden rounded-[6px] border-2 p-5 sm:p-6",
        tone === "dark" &&
          "border-foreground bg-[#0a0a0a] text-white shadow-[5px_5px_0_0_#b7ff00]",
        tone === "boundary" &&
          "border-foreground/80 bg-muted/50 text-foreground dark:border-white/25 dark:bg-white/[0.03]",
        tone === "accent" &&
          "border-foreground/85 bg-card text-foreground shadow-[4px_4px_0_0_#0a0a0a] dark:border-white/25 dark:shadow-[4px_4px_0_0_rgba(183,255,0,0.4)]",
      )}
    >
      <div className="flex flex-col gap-5 sm:flex-row sm:items-center">
        <div className="min-w-0 flex-1 space-y-2.5">
          <span
            className={cn(
              "inline-flex items-center px-2.5 py-0.5 font-mono text-[10px] font-bold uppercase tracking-[0.16em]",
              tone === "boundary"
                ? "border border-foreground/40 bg-background text-foreground dark:border-white/30"
                : "border border-black bg-[#b7ff00] text-black",
            )}
          >
            {eyebrow}
          </span>
          <h3
            className={cn(
              "font-serif text-lg font-black uppercase leading-snug tracking-[0.02em] sm:text-xl",
              tone === "dark" ? "text-white" : "text-foreground",
            )}
          >
            {title}
          </h3>
          <div
            className={cn(
              "space-y-2 text-sm leading-6",
              tone === "dark" ? "text-white/80" : "text-muted-foreground",
            )}
          >
            {children}
          </div>
        </div>

        {pose ? (
          <div className="flex shrink-0 justify-end sm:justify-center">
            <MascotPose
              pose={pose}
              flip={pose !== "think"}
              alt={poseAlt ?? title}
              className="h-28 w-28 sm:h-32 sm:w-32"
            />
          </div>
        ) : null}
      </div>
    </aside>
  );
}

/**
 * Visible FAQ cards + FAQPage JSON-LD schema for SEO & GEO (AI answer engines).
 */
export function WorkspaceFaq({
  locale = "en",
  heading,
  items,
}: {
  locale?: Locale;
  heading?: string;
  items: FaqItem[];
}) {
  const de = locale === "de";
  if (!items || items.length === 0) return null;

  const faqSchema = {
    "@context": "https://schema.org",
    "@type": "FAQPage",
    mainEntity: items.map((item) => ({
      "@type": "Question",
      name: item.question,
      acceptedAnswer: {
        "@type": "Answer",
        text: item.answer,
      },
    })),
  };

  return (
    <section className="not-prose my-12 border-t-2 border-foreground/15 pt-8 dark:border-white/15">
      <script
        type="application/ld+json"
        dangerouslySetInnerHTML={{ __html: safeJsonLdStringify(faqSchema) }}
      />
      <span className="inline-flex items-center border border-foreground/25 bg-muted px-2.5 py-0.5 font-mono text-[10px] font-bold uppercase tracking-[0.16em] text-accent-ink dark:border-white/20 dark:text-[#b7ff00]">
        FAQ
      </span>
      <h2 className="mt-2 font-serif text-2xl font-black uppercase tracking-[0.02em] text-foreground sm:text-3xl">
        {heading ??
          (de
            ? "Häufige Fragen aus der Praxis"
            : "Frequently asked questions")}
      </h2>

      <div className="mt-5 divide-y divide-foreground/15 rounded-[6px] border-2 border-foreground/85 bg-card dark:divide-white/15 dark:border-white/20">
        {items.map((item) => (
          <details key={item.question} open className="group p-5">
            <summary className="cursor-pointer list-none font-serif text-base font-black leading-snug text-foreground marker:hidden sm:text-lg">
              {item.question}
            </summary>
            <p className="mt-2.5 mb-0 text-sm leading-6 text-muted-foreground sm:text-[15px] sm:leading-7">
              {item.answer}
            </p>
          </details>
        ))}
      </div>
    </section>
  );
}

/**
 * Tailored closing CTA on every showcase workspace page:
 * 1) Open this live workspace
 * 2) Run Classifyre yourself (Apache-2.0 Docker / Helm)
 * 3) Email contact@classifyre.com (explicitly no sales process)
 */
export function WorkspaceClosingCta({
  locale = "en",
  slug,
  workspaceTitle,
  headline,
  body,
}: {
  locale?: Locale;
  slug: string;
  workspaceTitle: string;
  headline?: string;
  body?: string;
}) {
  const de = locale === "de";
  const liveUrl = `${SHOWCASE_ORIGIN}/${slug}`;
  const deployHref = de ? "/de/get/" : "/get/";
  const mailHref = `mailto:${CONTACT_EMAIL}?subject=${encodeURIComponent(
    de
      ? `Classifyre auf unseren Quellen (${workspaceTitle})`
      : `Classifyre on our own sources (${workspaceTitle})`,
  )}`;

  return (
    <section className="not-prose my-12 overflow-hidden rounded-[8px] border-2 border-foreground bg-[#0a0a0a] text-white shadow-[5px_5px_0_0_#b7ff00]">
      <div className="relative p-6 sm:p-8">
        <div className="landing-grid absolute inset-0 opacity-20" />
        <div className="relative space-y-5">
          <span className="inline-flex items-center border border-[#b7ff00] bg-[#b7ff00] px-2.5 py-0.5 font-mono text-[10px] font-bold uppercase tracking-[0.18em] text-black">
            {de
              ? "Nächster Schritt · Apache-2.0"
              : "Next step · Apache-2.0"}
          </span>

          <h2 className="font-hero text-3xl font-normal uppercase leading-[0.95] tracking-[0.02em] text-white sm:text-4xl">
            {headline ??
              (de
                ? "Auf Ihren eigenen Quellen testen — oder direkt live ansehen"
                : "Test it on your own sources — or inspect this workspace live")}
          </h2>

          <p className="max-w-2xl text-sm leading-7 text-white/80 sm:text-base">
            {body ??
              (de
                ? "Classifyre ist vollständig Open Source unter Apache-2.0. Es gibt nichts zu kaufen — keine Tarife, keine Pilotpakete, keinen bezahlten Support. Wenn Sie Fragen zu Ihrer eigenen Systemlandschaft haben, schreiben Sie direkt an contact@classifyre.com (das startet keinen Vertriebsprozess)."
                : "Classifyre is open-source data governance under Apache-2.0. Nothing is for sale: no prices, plans, pilots, or paid support. If you have questions about running this pattern on your own systems, email contact@classifyre.com — writing does not start a sales process.")}
          </p>

          <div className="flex flex-wrap items-center gap-3 pt-1">
            <a
              href={liveUrl}
              target="_blank"
              rel="noopener noreferrer"
              className="inline-flex items-center gap-2 border-2 border-[#b7ff00] bg-[#b7ff00] px-4 py-2.5 font-mono text-xs font-bold uppercase tracking-[0.13em] text-black no-underline transition-colors hover:bg-[#ccff4d]"
            >
              {de ? "Live-Workspace öffnen" : "Open live workspace"}
              <ArrowUpRight className="size-4" aria-hidden="true" />
            </a>

            <Link
              to={deployHref}
              className="inline-flex items-center gap-2 border-2 border-white/35 bg-white/5 px-4 py-2.5 font-mono text-xs font-bold uppercase tracking-[0.13em] text-white no-underline transition-colors hover:border-[#b7ff00] hover:text-[#b7ff00]"
            >
              <Terminal className="size-4" aria-hidden="true" />
              {de ? "Docker & Helm installieren" : "Install with Docker or Helm"}
            </Link>

            <a
              href={mailHref}
              className="inline-flex items-center gap-2 border-2 border-white/25 bg-transparent px-4 py-2.5 font-mono text-xs font-bold uppercase tracking-[0.13em] text-white/90 no-underline transition-colors hover:border-white hover:text-white"
            >
              <Mail className="size-4" aria-hidden="true" />
              {CONTACT_EMAIL}
            </a>
          </div>
        </div>
      </div>
    </section>
  );
}
