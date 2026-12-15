import * as React from "react";
import Link from "@docusaurus/Link";
import { translate } from "@docusaurus/Translate";
import type { Props } from "@theme/DocPaginator";
import { ArrowLeft, ArrowRight } from "lucide-react";

export default function DocPaginator({ previous, next }: Props) {
  if (!previous && !next) {
    return null;
  }

  return (
    <nav
      className="mt-10 grid grid-cols-1 gap-4 border-t border-foreground/12 pt-8 dark:border-white/12 sm:grid-cols-2"
      aria-label={translate({
        id: "theme.docs.paginator.navAriaLabel",
        message: "Docs pages",
        description: "The ARIA label for the docs pagination",
      })}
    >
      {previous ? (
        <Link
          to={previous.permalink}
          className="group flex flex-col justify-between gap-1.5 rounded-lg border border-foreground/12 bg-card px-5 py-4 text-left no-underline shadow-xs transition-all hover:border-foreground/30 hover:bg-muted/40 dark:border-white/12 dark:hover:border-white/25"
        >
          <span className="inline-flex items-center gap-1.5 font-mono text-[11px] font-medium uppercase tracking-[0.12em] text-muted-foreground">
            <ArrowLeft
              className="size-3.5 transition-transform duration-150 group-hover:-translate-x-0.5"
              aria-hidden="true"
            />
            {translate({
              id: "theme.docs.paginator.previous",
              message: "Previous",
            })}
          </span>
          <span className="text-sm font-semibold text-foreground transition-colors group-hover:text-accent-ink dark:group-hover:text-accent">
            {previous.title}
          </span>
        </Link>
      ) : (
        <div className="hidden sm:block" />
      )}

      {next ? (
        <Link
          to={next.permalink}
          className="group flex flex-col items-end justify-between gap-1.5 rounded-lg border border-foreground/12 bg-card px-5 py-4 text-right no-underline shadow-xs transition-all hover:border-foreground/30 hover:bg-muted/40 dark:border-white/12 dark:hover:border-white/25"
        >
          <span className="inline-flex items-center gap-1.5 font-mono text-[11px] font-medium uppercase tracking-[0.12em] text-muted-foreground">
            {translate({
              id: "theme.docs.paginator.next",
              message: "Next",
            })}
            <ArrowRight
              className="size-3.5 transition-transform duration-150 group-hover:translate-x-0.5"
              aria-hidden="true"
            />
          </span>
          <span className="text-sm font-semibold text-foreground transition-colors group-hover:text-accent-ink dark:group-hover:text-accent">
            {next.title}
          </span>
        </Link>
      ) : null}
    </nav>
  );
}
