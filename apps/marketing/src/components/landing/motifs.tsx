import type { CSSProperties, ReactNode } from "react";

import { cn } from "@workspace/ui/lib/utils";

import { Reveal } from "@site/src/components/reveal";

/**
 * The brand primitives of the case-dossier language. Everything on the
 * landing page is assembled from these so the page reads as one designed
 * document rather than a pile of components:
 *
 *   · small supporting text in sentence case, never tracked-out capitals;
 *   · dot leaders and exhibit pins: the paper index and the string board;
 *   · a display headline in League Gothic: the poster voice.
 */

/* ── Microtype ──────────────────────────────────────────────────────────── */

/** Small supporting text, in the sentence case of the rest of the page. */
export function Micro({
  children,
  className,
  as: Tag = "span",
}: {
  children: ReactNode;
  className?: string;
  as?: "span" | "p" | "figcaption" | "h3";
}) {
  return (
    <Tag
      className={cn(
        "font-sans text-[0.9375rem] font-semibold leading-snug",
        className,
      )}
    >
      {children}
    </Tag>
  );
}

/** Lime stamp chip: one per section, naming the exhibit. */
export function ExhibitMark({
  children,
  tone = "accent",
  className,
}: {
  children: ReactNode;
  tone?: "accent" | "outline" | "outline-light";
  className?: string;
}) {
  return (
    <Micro
      className={cn(
        "inline-flex items-center border-2 px-2.5 py-1",
        tone === "accent" && "border-accent bg-accent text-accent-foreground",
        tone === "outline" && "border-foreground/30 text-foreground/70",
        tone === "outline-light" && "border-white/25 text-white/65",
        className,
      )}
    >
      {children}
    </Micro>
  );
}

/** A slammed-on rubber stamp: decorative, rotated, once per page ideally. */
export function Stamp({
  children,
  className,
  delayMs = 600,
}: {
  children: ReactNode;
  className?: string;
  delayMs?: number;
}) {
  return (
    <span
      aria-hidden="true"
      className={cn(
        "cl-stamp pointer-events-none select-none border-[3px] border-accent px-2.5 py-1 font-mono text-[11px] font-black uppercase tracking-[0.24em] text-accent",
        className,
      )}
      style={{ "--cl-delay": `${delayMs}ms` } as CSSProperties}
    >
      {children}
    </span>
  );
}

/* ── Structure ──────────────────────────────────────────────────────────── */

/** Exhibit pin: the knot where threads meet. */
export function Pin({
  solid = true,
  className,
}: {
  solid?: boolean;
  className?: string;
}) {
  return (
    <span
      aria-hidden="true"
      className={cn("cl-pin", solid && "cl-pin-solid", className)}
    />
  );
}

/** A paper index row: label · dot-leader · value. */
export function DotRow({
  label,
  value,
  className,
  tone = "muted",
}: {
  label: ReactNode;
  value: ReactNode;
  className?: string;
  tone?: "muted" | "light";
}) {
  return (
    <div
      className={cn(
        "flex w-full items-end gap-2 font-mono text-[11px] font-bold uppercase tracking-[0.14em]",
        tone === "light" ? "text-white/55" : "text-muted-foreground",
        className,
      )}
    >
      <span className="shrink-0">{label}</span>
      <span className="cl-dots" aria-hidden="true" />
      <span className="min-w-0 text-right">{value}</span>
    </div>
  );
}

/** A thread rule: the evidence thread crossing a section break, with a pin. */
export function ThreadRule({
  label,
  className,
}: {
  label?: string;
  className?: string;
}) {
  return (
    <div
      aria-hidden="true"
      className={cn("flex items-center gap-3 text-muted-foreground", className)}
    >
      <span className="h-0.5 flex-1 bg-accent/70" />
      <Pin />
      {label ? (
        <Micro className="text-muted-foreground/80">{label}</Micro>
      ) : null}
      <span className="h-0.5 flex-1 bg-accent/70" />
    </div>
  );
}

/** Section headline: the display title and at most two lines of copy. */
export function LandingHead({
  id,
  title,
  lede,
  tone = "light",
  aside,
}: {
  id: string;
  title: ReactNode;
  lede?: string;
  /** "light" = theme background, "dark" = black band. */
  tone?: "light" | "dark";
  aside?: ReactNode;
}) {
  return (
    <div className="flex flex-col gap-6 lg:flex-row lg:items-end lg:justify-between">
      <div className={cn("pb-head", tone === "dark" && "text-white")}>
        <h2 id={id} className="pb-h2">
          {title}
        </h2>
        {lede ? <p className="po-lede">{lede}</p> : null}
      </div>
      {aside ? <div className="shrink-0">{aside}</div> : null}
    </div>
  );
}

/** Standard section frame with the page's vertical rhythm. */
export function LandingSection({
  children,
  id,
  className,
  width = "wide",
}: {
  children: ReactNode;
  id?: string;
  className?: string;
  /** "wide" = full container, "column" = the narrow reading measure. */
  width?: "wide" | "column";
}) {
  return (
    <section id={id} aria-labelledby={id} className={cn("relative", className)}>
      <div
        className={cn(
          "mx-auto w-full px-4 sm:px-6 lg:px-10",
          width === "wide" ? "max-w-7xl" : "max-w-5xl",
        )}
      >
        {children}
      </div>
    </section>
  );
}

/** Reveal wrapper with the section rhythm defaults. */
export function Enter({
  children,
  className,
  delayMs = 0,
  as = "div",
}: {
  children: ReactNode;
  className?: string;
  delayMs?: number;
  as?: "div" | "section" | "figure" | "li";
}) {
  return (
    <Reveal className={className} delayMs={delayMs} as={as}>
      {children}
    </Reveal>
  );
}
