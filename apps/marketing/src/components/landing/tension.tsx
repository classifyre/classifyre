import * as React from "react";
import {
  ArrowDown,
  BarChart3,
  Bot,
  Database,
  EyeOff,
  HardDrive,
  KeyRound,
  Layers,
  PackageCheck,
  Plug,
  ScanSearch,
  ShieldCheck,
  Table2,
  Terminal,
  Users,
  type LucideIcon,
} from "lucide-react";

import { cn } from "@workspace/ui/lib/utils";

import { getLandingCopy } from "@site/src/content/landing";
import type { Locale } from "@site/src/lib/locale";
import { withLocalePrefix } from "@site/src/lib/locale";
import { routes } from "@site/src/lib/site";
import {
  LandingHead,
  LandingSection,
  Micro,
  Enter,
} from "@site/src/components/landing/motifs";

const SOURCE_ICONS: readonly LucideIcon[] = [
  Database,
  Layers,
  HardDrive,
  Plug,
];

const PILLAR_ICONS: readonly LucideIcon[] = [
  ScanSearch,
  Users,
  EyeOff,
  PackageCheck,
];

const TOOL_ICONS: readonly LucideIcon[] = [
  BarChart3,
  Table2,
  Bot,
  Terminal,
];

const BEAT_MS = 1800;

/**
 * Animated SVG conduit linking four rows on one side into the Classifyre
 * governance core in the center (or fanning back out on the right).
 * Reuses the landing page's `.cl-travel` pulse language and adapts its ink
 * automatically between light (`--color-accent-ink`) and dark (`--color-accent`).
 */
function FlowBridge({
  side,
  activeIndex,
}: {
  side: "in" | "out";
  activeIndex: number;
}) {
  // Normalized 0..100 y-positions aligning cleanly with the 4 middle rows
  // across the symmetric 3-column layout (header + 4 rows + bottom rail).
  const ys = [31, 44, 57, 70];
  const centerYs = [33, 45, 57, 69];

  return (
    <div
      aria-hidden="true"
      className="relative hidden h-full w-full items-center justify-center lg:flex"
    >
      <svg
        viewBox="0 0 64 100"
        preserveAspectRatio="none"
        className="h-full w-full overflow-visible"
      >
        {ys.map((outerY, index) => {
          const innerY = centerYs[index] ?? 50;
          const x1 = 0;
          const x2 = 64;
          const y1 = side === "in" ? outerY : innerY;
          const y2 = side === "in" ? innerY : outerY;
          const d = `M ${x1} ${y1} C 32 ${y1}, 32 ${y2}, ${x2} ${y2}`;
          const isLit = activeIndex === index;

          return (
            <g key={index}>
              {/* Static conduit track */}
              <path
                d={d}
                fill="none"
                stroke="currentColor"
                strokeWidth={isLit ? 1.75 : 1.15}
                strokeDasharray="3 3"
                vectorEffect="non-scaling-stroke"
                className={cn(
                  "transition-colors duration-300",
                  isLit
                    ? "text-accent-ink/75 dark:text-accent/70"
                    : "text-foreground/20 dark:text-white/18",
                )}
              />

              {/* Animated data pulse traveling left → right */}
              <path
                d={d}
                pathLength={1}
                fill="none"
                stroke="currentColor"
                strokeWidth={isLit ? 2.8 : 2}
                strokeLinecap="round"
                vectorEffect="non-scaling-stroke"
                className={cn(
                  "cl-arch-pulse transition-opacity duration-300",
                  isLit
                    ? "text-accent-ink opacity-100 dark:text-accent"
                    : "text-accent-ink/55 opacity-75 dark:text-accent/55",
                )}
                style={
                  {
                    "--cl-dur": "2.8s",
                    "--cl-delay": `${index * 420 + (side === "out" ? 650 : 0)}ms`,
                  } as React.CSSProperties
                }
              />
            </g>
          );
        })}
      </svg>
    </div>
  );
}

/**
 * Compact vertical connector for mobile / tablet viewports where the 3-stage
 * architecture stacks top-to-bottom.
 */
function MobileFlowConnector({ label }: { label: string }) {
  return (
    <div
      aria-hidden="true"
      className="flex items-center justify-center gap-2 py-1 text-accent-ink dark:text-accent lg:hidden"
    >
      <span className="h-px flex-1 border-t border-dashed border-foreground/20 dark:border-white/18" />
      <span className="inline-flex items-center gap-1.5 rounded-full border border-accent-ink/30 bg-accent/15 px-2.5 py-0.5 font-mono text-[10px] font-bold uppercase tracking-[0.14em] text-accent-ink dark:border-accent/40 dark:bg-accent/10 dark:text-accent">
        <ArrowDown className="size-3" />
        {label}
      </span>
      <span className="h-px flex-1 border-t border-dashed border-foreground/20 dark:border-white/18" />
    </div>
  );
}

/**
 * Why Classifyre: full-width animated architecture schematic showing how
 * Classifyre sits cleanly in the middle as a self-hosted governance layer
 * between existing data sources (plus IAM) and governed consumption tools —
 * without forcing any stack migration.
 */
function ArchitectureDiagram({ locale }: { locale: Locale }) {
  const { diagram, figureCaption } = getLandingCopy(locale).tension;
  const de = locale === "de";

  const [autoBeat, setAutoBeat] = React.useState(0);
  const [hoveredPillar, setHoveredPillar] = React.useState<number | null>(null);

  React.useEffect(() => {
    if (window.matchMedia("(prefers-reduced-motion: reduce)").matches) return;
    const id = window.setInterval(
      () => setAutoBeat((b) => (b + 1) % diagram.centerPillars.length),
      BEAT_MS,
    );
    return () => window.clearInterval(id);
  }, [diagram.centerPillars.length]);

  const activeIndex = hoveredPillar ?? autoBeat;

  return (
    <figure className="relative overflow-hidden rounded-xl border-2 border-foreground/15 bg-card p-3 shadow-sm dark:border-white/15 sm:p-5 lg:p-6">
      {/* Subtle architectural blueprint backdrop */}
      <div
        aria-hidden="true"
        className="landing-grid pointer-events-none absolute inset-0 opacity-[0.06] dark:opacity-[0.08]"
      />

      {/* Top role strip: immediately communicates Left (stays) -> Middle (Classifyre) -> Right (existing tools) */}
      <div className="relative mb-4 flex flex-wrap items-center justify-between gap-2 border-b border-foreground/10 pb-3 dark:border-white/10">
        <div className="flex items-center gap-2">
          <span
            aria-hidden="true"
            className="cl-pin-pulse inline-block size-2 rounded-full bg-accent-ink dark:bg-accent"
          />
          <Micro className="text-foreground/80">
            {de
              ? "Architektur · Keine Migration · Direkt an der Quelle"
              : "Architecture · Zero Migration · In-Place Layer"}
          </Micro>
        </div>
        <Micro className="text-muted-foreground">
          {de
            ? "Ihre Systeme bleiben — Classifyre schützt dazwischen"
            : "Your stack stays untouched — Classifyre governs in the middle"}
        </Micro>
      </div>

      {/* Full-width 3-stage architecture flow with animated SVG conduits */}
      <div className="relative grid gap-3 lg:grid-cols-[minmax(0,1fr)_56px_minmax(0,1.42fr)_56px_minmax(0,1fr)] lg:items-stretch lg:gap-0">
        {/* ── Stage 1: Existing Data Estate (Untouched) ─────────────────── */}
        <div className="flex flex-col rounded-lg border border-dashed border-foreground/25 bg-background/95 p-3.5 dark:border-white/20 dark:bg-[#111111]/95 sm:p-4">
          <div className="flex items-center justify-between gap-2">
            <div className="flex min-w-0 items-center gap-2">
              <span className="flex size-7 shrink-0 items-center justify-center rounded-md border border-foreground/15 bg-muted text-foreground/80 dark:border-white/15">
                <Database className="size-3.5" aria-hidden="true" />
              </span>
              <Micro className="truncate text-foreground/85">
                {diagram.leftLabel}
              </Micro>
            </div>
            <span className="shrink-0 rounded border border-foreground/15 bg-muted/70 px-1.5 py-0.5 font-mono text-[9px] font-bold uppercase tracking-[0.12em] text-muted-foreground dark:border-white/12">
              {de ? "Vor Ort" : "In place"}
            </span>
          </div>

          <ul className="my-4 grid flex-1 content-center gap-2 sm:grid-cols-2 lg:grid-cols-1">
            {diagram.leftSources.map((src, index) => {
              const Icon = SOURCE_ICONS[index] ?? Database;
              const isLit = activeIndex === index;
              return (
                <li
                  key={src}
                  className={cn(
                    "relative flex items-center gap-2.5 rounded-md border px-3 py-2.5 font-mono text-xs transition-colors duration-300",
                    isLit
                      ? "border-accent-ink/45 bg-accent/12 text-foreground dark:border-accent/55 dark:bg-accent/10"
                      : "border-foreground/12 bg-card text-foreground/85 dark:border-white/10 dark:bg-white/[0.03]",
                  )}
                >
                  <Icon
                    className={cn(
                      "size-3.5 shrink-0 transition-colors duration-300",
                      isLit
                        ? "text-accent-ink dark:text-accent"
                        : "text-muted-foreground",
                    )}
                    aria-hidden="true"
                  />
                  <span className="min-w-0 leading-snug">{src}</span>
                  <span
                    aria-hidden="true"
                    className={cn(
                      "ml-auto hidden size-2 shrink-0 rounded-full transition-colors duration-300 lg:inline-block",
                      isLit
                        ? "bg-accent-ink dark:bg-accent"
                        : "bg-foreground/20 dark:bg-white/20",
                    )}
                  />
                </li>
              );
            })}
          </ul>

          <div className="border-t border-dashed border-foreground/15 pt-2.5 font-mono text-[10px] uppercase tracking-[0.14em] text-muted-foreground dark:border-white/15">
            {de
              ? "Keine Kopien · Pipelines unverändert"
              : "Zero copies · Pipelines untouched"}
          </div>
        </div>

        {/* Left → Center conduit */}
        <FlowBridge side="in" activeIndex={activeIndex} />
        <MobileFlowConnector
          label={de ? "Direkt gelesen" : "Read in place"}
        />

        {/* ── Stage 2: Classifyre Governance Layer (Centerpiece) ────────── */}
        <div className="relative flex flex-col justify-between overflow-hidden rounded-lg border-2 border-black bg-[#0a0a0a] text-white shadow-md dark:border-accent/70">
          {/* Acid-green top edge stripe */}
          <div
            aria-hidden="true"
            className="h-1 w-full bg-accent"
          />
          <div
            aria-hidden="true"
            className="landing-grid pointer-events-none absolute inset-0 opacity-[0.1]"
          />

          <div className="relative flex flex-1 flex-col p-4 sm:p-5">
            {/* Layer header */}
            <div className="flex items-start gap-2.5">
              <span className="flex size-8 shrink-0 items-center justify-center rounded-md bg-accent text-black">
                <ShieldCheck
                  className="size-4"
                  strokeWidth={2.3}
                  aria-hidden="true"
                />
              </span>
              <div className="min-w-0">
                <Micro className="block tracking-[0.16em] text-accent">
                  {diagram.centerSub}
                </Micro>
                <p className="mt-1 font-serif text-base font-black uppercase leading-tight tracking-[0.03em] text-white sm:text-lg">
                  {diagram.centerTitle}
                </p>
              </div>
            </div>

            {/* 4 Interactive / animated governance pillars */}
            <ul
              className="my-4 grid flex-1 content-center gap-2"
              onMouseLeave={() => setHoveredPillar(null)}
            >
              {diagram.centerPillars.map((pillar, index) => {
                const Icon = PILLAR_ICONS[index] ?? ShieldCheck;
                const isLit = activeIndex === index;
                return (
                  <li
                    key={pillar}
                    onMouseEnter={() => setHoveredPillar(index)}
                    className={cn(
                      "flex items-center gap-2.5 rounded-md border px-3 py-2.5 font-mono text-xs transition-all duration-300",
                      isLit
                        ? "border-accent bg-accent/15 text-white shadow-[0_0_20px_-6px_rgba(183,255,0,0.45)]"
                        : "border-white/12 bg-white/[0.04] text-white/80 hover:border-white/25",
                    )}
                  >
                    <span
                      className={cn(
                        "flex size-6 shrink-0 items-center justify-center rounded border text-[10px] font-bold transition-colors duration-300",
                        isLit
                          ? "border-accent bg-accent text-black"
                          : "border-white/20 bg-white/[0.05] text-accent",
                      )}
                    >
                      <Icon className="size-3.5" aria-hidden="true" />
                    </span>
                    <span className="min-w-0 flex-1 font-medium leading-snug">
                      {pillar}
                    </span>
                    <span
                      aria-hidden="true"
                      className={cn(
                        "font-mono text-[10px] font-bold tracking-[0.12em] transition-colors duration-300",
                        isLit ? "text-accent" : "text-white/35",
                      )}
                    >
                      0{index + 1}
                    </span>
                  </li>
                );
              })}
            </ul>

            {/* Integrated Existing IAM Dock — proves IAM also stays untouched */}
            <div className="rounded-md border border-dashed border-white/22 bg-white/[0.03] px-3 py-2.5">
              <div className="flex flex-wrap items-center gap-x-2 gap-y-1">
                <span className="inline-flex items-center gap-1.5 text-accent">
                  <KeyRound className="size-3.5 shrink-0" aria-hidden="true" />
                  <Micro className="text-accent">{diagram.iamLabel}</Micro>
                </span>
                <span
                  aria-hidden="true"
                  className="hidden h-3 w-px bg-white/20 sm:inline-block"
                />
                <span className="font-mono text-[11px] leading-snug text-white/80">
                  {diagram.iamSystems}
                </span>
              </div>
            </div>
          </div>
        </div>

        {/* Center → Right conduit */}
        <FlowBridge side="out" activeIndex={activeIndex} />
        <MobileFlowConnector
          label={de ? "Maskiert & protokolliert" : "Masked & audited"}
        />

        {/* ── Stage 3: Governed Consumption (Existing Tools) ────────────── */}
        <div className="flex flex-col rounded-lg border border-dashed border-foreground/25 bg-background/95 p-3.5 dark:border-white/20 dark:bg-[#111111]/95 sm:p-4">
          <div className="flex items-center justify-between gap-2">
            <div className="flex min-w-0 items-center gap-2">
              <span className="flex size-7 shrink-0 items-center justify-center rounded-md border border-foreground/15 bg-muted text-foreground/80 dark:border-white/15">
                <BarChart3 className="size-3.5" aria-hidden="true" />
              </span>
              <Micro className="truncate text-foreground/85">
                {diagram.rightLabel}
              </Micro>
            </div>
            <span className="shrink-0 rounded border border-accent-ink/25 bg-accent/15 px-1.5 py-0.5 font-mono text-[9px] font-bold uppercase tracking-[0.12em] text-accent-ink dark:border-accent/35 dark:bg-accent/10 dark:text-accent">
              {de ? "Live" : "Live"}
            </span>
          </div>

          <ul className="my-4 grid flex-1 content-center gap-2 sm:grid-cols-2 lg:grid-cols-1">
            {diagram.rightTools.map((tool, index) => {
              const Icon = TOOL_ICONS[index] ?? BarChart3;
              const isLit = activeIndex === index;
              return (
                <li
                  key={tool}
                  className={cn(
                    "relative flex items-center gap-2.5 rounded-md border px-3 py-2.5 font-mono text-xs transition-colors duration-300",
                    isLit
                      ? "border-accent-ink/45 bg-accent/12 text-foreground dark:border-accent/55 dark:bg-accent/10"
                      : "border-foreground/12 bg-card text-foreground/85 dark:border-white/10 dark:bg-white/[0.03]",
                  )}
                >
                  <span
                    aria-hidden="true"
                    className={cn(
                      "hidden size-2 shrink-0 rounded-full transition-colors duration-300 lg:inline-block",
                      isLit
                        ? "bg-accent-ink dark:bg-accent"
                        : "bg-foreground/20 dark:bg-white/20",
                    )}
                  />
                  <Icon
                    className={cn(
                      "size-3.5 shrink-0 transition-colors duration-300",
                      isLit
                        ? "text-accent-ink dark:text-accent"
                        : "text-muted-foreground",
                    )}
                    aria-hidden="true"
                  />
                  <span className="min-w-0 leading-snug">{tool}</span>
                </li>
              );
            })}
          </ul>

          <div className="border-t border-dashed border-foreground/15 pt-2.5 font-mono text-[10px] uppercase tracking-[0.14em] text-muted-foreground dark:border-white/15">
            {de
              ? "Maskiert je Gruppe · Jeder Zugriff protokolliert"
              : "Masked by group · Every read logged"}
          </div>
        </div>
      </div>

      <figcaption className="relative mt-4 flex flex-wrap items-center justify-between gap-2 border-t border-foreground/10 pt-3 dark:border-white/10">
        <Micro className="text-muted-foreground">{figureCaption}</Micro>
        <a
          href={`${withLocalePrefix(locale, routes.dataProducts)}/`}
          className="font-mono text-[10px] font-bold uppercase tracking-[0.16em] text-accent-ink underline-offset-4 hover:underline dark:text-accent"
        >
          {de
            ? "Wie Data Products funktionieren →"
            : "See how Data Products work →"}
        </a>
      </figcaption>
    </figure>
  );
}

export function Tension({ locale }: { locale: Locale }) {
  const copy = getLandingCopy(locale);
  return (
    <LandingSection className="py-16 lg:py-24">
      <div aria-labelledby="tension-title">
        <LandingHead
          id="tension-title"
          mark={copy.tension.marker}
          title={copy.tension.title}
          lede={copy.tension.lede}
        />

        {/* Immediately visible, full-width governance-layer visualization */}
        <div className="mt-10">
          <ArchitectureDiagram locale={locale} />
        </div>

        {/* Four architectural proof points across full width */}
        <ul className="mt-10 grid gap-6 sm:grid-cols-2 lg:grid-cols-4">
          {copy.tension.notes.map((note, index) => (
            <Enter key={note.label} as="li" delayMs={index * 70}>
              <div className="h-full border-t-2 border-foreground/80 pt-4">
                <Micro className="text-accent-ink dark:text-accent">
                  {note.label}
                </Micro>
                <h3 className="mt-2 font-sans text-base font-bold leading-snug text-foreground">
                  {note.title}
                </h3>
                <p className="mt-1.5 text-sm leading-6 text-muted-foreground">
                  {note.body}
                </p>
              </div>
            </Enter>
          ))}
        </ul>

        <Enter className="mt-10">
          <div className="rounded-xl border border-foreground/12 bg-muted/50 p-5 dark:border-white/12 sm:p-7">
            <p className="max-w-4xl text-base font-medium leading-8 text-foreground sm:text-lg">
              {copy.tension.kicker}
            </p>
          </div>
        </Enter>
      </div>
    </LandingSection>
  );
}
