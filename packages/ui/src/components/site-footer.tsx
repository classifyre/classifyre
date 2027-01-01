import type { ReactNode } from "react";
import { ArrowUpRight } from "lucide-react";
import { siGithub, siSubstack, siX, siYoutube } from "simple-icons";

import { cn } from "../lib/utils";
import {
  contactEmail,
  showcaseSiteUrl,
  docsSiteUrl,
  marketingPaths,
  repositoryUrl,
  slackUrl,
  substackUrl,
  xUrl,
  youtubeUrl,
} from "../lib/site-links";
import { simpleIconComponent } from "./simple-icon";
import { softwareVersionLabel } from "../lib/software-version";
import { CookieSettingsButton } from "./cookie-consent-banner";

/**
 * The public footer, shared by the marketing site and the docs site.
 *
 * Both sites render it as their Docusaurus footer, so it is one
 * component rather than two that drift: the same logo lockup, the same
 * navigation as the header, and the same legal strip on both. The band is
 * always black — it is a deliberate hard stop at the bottom of the page, not a
 * themed surface, so it does not flip with light/dark mode.
 *
 * `origin` is the only difference between the two callers. On the marketing
 * site the routes resolve same-origin and it stays empty; the docs site passes
 * `marketingSiteUrl` so the same paths become absolute links back.
 */

type FooterLink = {
  label: string;
  href: string;
  /** Leaves the current site — renders the arrow and opens in a new tab. */
  external?: boolean;
};

function LinkList({ links }: { links: readonly FooterLink[] }) {
  return (
    <ul className="space-y-2.5">
      {links.map((link) => (
        <li key={link.label}>
          <a
            href={link.href}
            {...(link.external
              ? { target: "_blank", rel: "noreferrer" }
              : null)}
            className="group inline-flex items-center gap-1.5 text-[13px] leading-6 text-white/70 transition-colors hover:text-accent"
          >
            <span className="decoration-accent decoration-2 underline-offset-4 group-hover:underline">
              {link.label}
            </span>
            {link.external ? (
              <ArrowUpRight
                aria-hidden="true"
                className="size-3.5 shrink-0 text-white/35 transition-all group-hover:-translate-y-px group-hover:translate-x-px group-hover:text-accent"
              />
            ) : null}
          </a>
        </li>
      ))}
    </ul>
  );
}

function ColumnHead({ children }: { children: ReactNode }) {
  return (
    <div className="mb-5 flex items-center gap-3">
      <span className="font-mono text-[10px] font-bold uppercase tracking-[0.18em] text-white/60">
        {children}
      </span>
      <span aria-hidden="true" className="h-px flex-1 bg-white/12" />
    </div>
  );
}

function SlackIcon({ className }: { className?: string }) {
  return (
    <svg
      viewBox="0 0 24 24"
      className={className}
      fill="currentColor"
      role="img"
      aria-label="Slack"
    >
      <path d="M5.042 15.165a2.528 2.528 0 0 1-2.52 2.523A2.528 2.528 0 0 1 0 15.165a2.527 2.527 0 0 1 2.522-2.52h2.52v2.52zm1.271 0a2.527 2.527 0 0 1 2.521-2.52 2.527 2.527 0 0 1 2.521 2.52v6.313A2.528 2.528 0 0 1 8.834 24a2.528 2.528 0 0 1-2.521-2.522v-6.313zM8.834 5.042a2.528 2.528 0 0 1-2.521-2.52A2.528 2.528 0 0 1 8.834 0a2.528 2.528 0 0 1 2.521 2.522v2.52H8.834zm0 1.271a2.528 2.528 0 0 1 2.521 2.521 2.528 2.528 0 0 1-2.521 2.521H2.522A2.528 2.528 0 0 1 0 8.834a2.528 2.528 0 0 1 2.522-2.521h6.312zm10.122 2.521a2.528 2.528 0 0 1 2.522-2.521A2.528 2.528 0 0 1 24 8.834a2.528 2.528 0 0 1-2.522 2.521h-2.522V8.834zm-1.268 0a2.528 2.528 0 0 1-2.523 2.521 2.527 2.527 0 0 1-2.52-2.521V2.522A2.527 2.527 0 0 1 15.165 0a2.528 2.528 0 0 1 2.523 2.522v6.312zm-2.523 10.122a2.528 2.528 0 0 1 2.523 2.522A2.528 2.528 0 0 1 15.165 24a2.527 2.527 0 0 1-2.52-2.522v-2.522h2.52zm0-1.268a2.527 2.527 0 0 1-2.52-2.523 2.526 2.526 0 0 1 2.52-2.52h6.313A2.527 2.527 0 0 1 24 15.165a2.528 2.528 0 0 1-2.522 2.523h-6.313z" />
    </svg>
  );
}

const socialLinks = [
  { title: "YouTube", href: youtubeUrl, Icon: simpleIconComponent(siYoutube) },
  { title: "X", href: xUrl, Icon: simpleIconComponent(siX) },
  { title: "Substack", href: substackUrl, Icon: simpleIconComponent(siSubstack) },
  { title: "GitHub", href: repositoryUrl, Icon: simpleIconComponent(siGithub) },
  { title: "Join our Slack", href: slackUrl, Icon: SlackIcon },
] as const;

export interface SiteFooterCopy {
  tagline: string;
  blurb: string;
  navHeading: string;
  navHome: string;
  navAbout: string;
  navGet: string;
  navSources: string;
  navSupport: string;
  navBlog: string;
  navDocumentation: string;
  navShowcase: string;
  navGithub: string;
  navSlack: string;
  legalHeading: string;
  security: string;
  privacy: string;
  imprint: string;
  releaseNotes: string;
  cookieSettings: string;
  contact: string;
  baselineTagline: string;
}

const DEFAULT_COPY: SiteFooterCopy = {
  tagline: "Data Governance Platform",
  blurb:
    "End-to-end data governance for the systems you already run. Connect your sources, classify sensitive data, enforce row and column masking by group, publish governed data products, and give teams live SQL, Power BI, and Excel access with every table read with SQL logged.",
  navHeading: "Navigate",
  navHome: "Home",
  navAbout: "About",
  navGet: "Deploy",
  navSources: "Sources",
  navSupport: "Support & Tailoring",
  navBlog: "Blog",
  navDocumentation: "Documentation",
  navShowcase: "Live showcase",
  navGithub: "GitHub",
  navSlack: "Join our Slack",
  legalHeading: "Legal & contact",
  security: "Security",
  privacy: "Privacy & cookie policy",
  imprint: "Legal notice",
  releaseNotes: "Release notes",
  cookieSettings: "Cookie settings",
  contact: "Contact",
  baselineTagline: "Built in Austria · Apache-2.0 · Deployed worldwide",
};

export function SiteFooter({
  origin = "",
  logoSrc = "/clasifyre_icon.png",
  className,
  copy,
  showcaseHref = `${showcaseSiteUrl}/`,
  topics,
  compare,
}: {
  /** Prefix for marketing routes. Empty on the marketing site itself. */
  origin?: string;
  logoSrc?: string;
  className?: string;
  /** Copy overrides, so a translated site can pass localized strings. */
  copy?: Partial<SiteFooterCopy>;
  /**
   * Showcase link override, so a translated site can point at its locale
   * (e.g. the `/de` showcase). Defaults to the unprefixed showcase.
   */
  showcaseHref?: string;
  /**
   * An extra column of links, used by the marketing site for its topic
   * pages (data masking, PII discovery, …). Hrefs are used as given.
   */
  topics?: { heading: string; links: readonly { label: string; href: string }[] };
  /**
   * Optional comparison ("Versus") column for architecture comparisons.
   */
  compare?: { heading: string; links: readonly { label: string; href: string }[] };
}) {
  const marketing = (path: string) => `${origin}${path}`;
  const text = { ...DEFAULT_COPY, ...copy };

  /* Mirrors the header: the Product menu, Blog, Documentation, and the two
     actions that live as buttons up there (Showcase, GitHub). */
  const navigation: readonly FooterLink[] = [
    { label: text.navHome, href: marketing(marketingPaths.home) },
    { label: text.navAbout, href: marketing(marketingPaths.madeInEurope) },
    { label: text.navGet, href: marketing(marketingPaths.get) },
    { label: text.navSources, href: marketing(marketingPaths.sources) },
    { label: text.navSupport, href: marketing(marketingPaths.support) },
    { label: text.navBlog, href: marketing(marketingPaths.blog) },
    {
      label: text.releaseNotes,
      href: marketing(marketingPaths.releaseNotes),
    },
    { label: text.navDocumentation, href: `${docsSiteUrl}/`, external: true },
    { label: text.navShowcase, href: showcaseHref, external: true },
    { label: text.navGithub, href: repositoryUrl, external: true },
    { label: text.navSlack, href: slackUrl, external: true },
  ];

  return (
    <div
      className={cn(
        "w-full border-t-2 border-white/20 bg-black text-white",
        className,
      )}
    >
      <div
        className={cn(
          "mx-auto grid w-full max-w-7xl gap-10 px-6 py-12 lg:gap-10 lg:px-10 lg:py-16",
          topics && compare
            ? "sm:grid-cols-2 lg:grid-cols-[1.35fr_1fr_0.95fr_0.95fr_0.95fr]"
            : topics || compare
              ? "sm:grid-cols-2 lg:grid-cols-[1.4fr_1fr_1fr_1fr]"
              : "lg:grid-cols-[1.5fr_1fr_1fr]",
        )}
      >
        {/* ── Identity ─────────────────────────────────────────────── */}
        <div className="max-w-md">
          <a
            href={marketing(marketingPaths.home)}
            className="inline-flex items-center gap-3"
          >
            <span className="flex aspect-square size-10 items-center justify-center overflow-hidden rounded-lg border-0 ">
              <img
                src={logoSrc}
                width={40}
                height={40}
                alt=""
                className="size-full object-cover"
              />
            </span>
            <span className="grid text-left leading-tight">
              <span className="font-serif text-lg font-bold tracking-[0.04em]">
                Classifyre
              </span>
              <span className="font-mono text-[10px] uppercase tracking-[0.16em] text-accent">
                {text.tagline}
              </span>
            </span>
          </a>

          <p className="mt-6 text-[15px] leading-7 text-white/70">
            {text.blurb}
          </p>

          <ul className="mt-6 flex items-center gap-3">
            {socialLinks.map(({ title, href, Icon }) => (
              <li key={title}>
                <a
                  href={href}
                  target="_blank"
                  rel="noreferrer"
                  title={title}
                  className="flex size-9 items-center justify-center border-2 border-white/20 text-white/70 transition-colors hover:border-accent hover:text-accent"
                >
                  <Icon className="size-4" />
                </a>
              </li>
            ))}
          </ul>

          <p className="mt-6 font-mono text-[10px] uppercase tracking-[0.18em] text-white/60">
            Docker · Kubernetes · OpenShift
          </p>
        </div>

        {topics ? (
          <nav aria-label={topics.heading}>
            <ColumnHead>{topics.heading}</ColumnHead>
            <LinkList links={topics.links} />
          </nav>
        ) : null}

        {compare ? (
          <nav aria-label={compare.heading}>
            <ColumnHead>{compare.heading}</ColumnHead>
            <LinkList links={compare.links} />
          </nav>
        ) : null}

        {/* ── Navigation, mirroring the header ─────────────────────── */}
        <nav aria-label="Footer">
          <ColumnHead>{text.navHeading}</ColumnHead>
          <LinkList links={navigation} />
        </nav>

        {/* ── Legal & contact ──────────────────────────────────────── */}
        <div>
          <ColumnHead>{text.legalHeading}</ColumnHead>
          <ul className="space-y-2.5">
            <li>
              <a
                href={marketing(marketingPaths.security)}
                className="text-[13px] leading-6 text-white/70 decoration-accent decoration-2 underline-offset-4 transition-colors hover:text-accent hover:underline"
              >
                {text.security}
              </a>
            </li>
            <li>
              <a
                href={marketing(marketingPaths.privacy)}
                className="text-[13px] leading-6 text-white/70 decoration-accent decoration-2 underline-offset-4 transition-colors hover:text-accent hover:underline"
              >
                {text.privacy}
              </a>
            </li>
            <li>
              <a
                href={marketing(marketingPaths.imprint)}
                className="text-[13px] leading-6 text-white/70 decoration-accent decoration-2 underline-offset-4 transition-colors hover:text-accent hover:underline"
              >
                {text.imprint}
              </a>
            </li>
            <li>
              {/* Withdrawing consent has to be as easy as giving it —
                  GDPR Art. 7(3) is explicit about that. */}
              <CookieSettingsButton
                label={text.cookieSettings}
                className="text-left text-[13px] leading-6 text-white/70 decoration-accent decoration-2 underline-offset-4 transition-colors hover:text-accent hover:underline"
              />
            </li>
            <li>
              <a
                href={`mailto:${contactEmail}`}
                className="text-[13px] leading-6 text-white/70 decoration-accent decoration-2 underline-offset-4 transition-colors hover:text-accent hover:underline"
              >
                {text.contact}
              </a>
            </li>
          </ul>
        </div>
      </div>

      {/* ── Baseline ───────────────────────────────────────────────── */}
      <div className="border-t-2 border-white/20">
        <div className="mx-auto flex w-full max-w-7xl flex-col gap-3 px-6 py-5 font-mono text-[10px] uppercase tracking-[0.16em] text-white/60 sm:flex-row sm:items-center sm:justify-between lg:px-10">
          <span>
            © {new Date().getFullYear()} Classifyre · Apache-2.0 · v
            {softwareVersionLabel}
          </span>
          <span className="text-white/60">{text.baselineTagline}</span>
        </div>
      </div>
    </div>
  );
}
