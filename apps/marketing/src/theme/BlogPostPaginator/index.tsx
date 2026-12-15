import * as React from "react";
import Link from "@docusaurus/Link";
import { translate } from "@docusaurus/Translate";
import type { Props } from "@theme/BlogPostPaginator";
import { ArrowLeft, ArrowRight } from "lucide-react";

export default function BlogPostPaginator({ nextItem, prevItem }: Props) {
  if (!prevItem && !nextItem) {
    return null;
  }

  return (
    <nav
      className="not-prose mt-12 grid grid-cols-1 gap-4 border-t border-foreground/12 pt-8 dark:border-white/12 sm:grid-cols-2"
      aria-label={translate({
        id: "theme.blog.post.paginator.navAriaLabel",
        message: "Blog post page navigation",
      })}
    >
      {prevItem ? (
        <Link
          to={prevItem.permalink}
          className="group flex flex-col justify-between gap-1.5 rounded-lg border border-foreground/12 bg-card px-5 py-4 text-left no-underline shadow-xs transition-all hover:border-foreground/30 hover:bg-muted/40 dark:border-white/12 dark:hover:border-white/25"
        >
          <span className="inline-flex items-center gap-1.5 font-mono text-[11px] font-medium uppercase tracking-[0.12em] text-muted-foreground">
            <ArrowLeft
              className="size-3.5 transition-transform duration-150 group-hover:-translate-x-0.5"
              aria-hidden="true"
            />
            {translate({
              id: "theme.blog.post.paginator.newerPost",
              message: "Newer Post",
            })}
          </span>
          <span className="text-sm font-semibold text-foreground transition-colors group-hover:text-accent-ink dark:group-hover:text-accent">
            {prevItem.title}
          </span>
        </Link>
      ) : (
        <div className="hidden sm:block" />
      )}

      {nextItem ? (
        <Link
          to={nextItem.permalink}
          className="group flex flex-col items-end justify-between gap-1.5 rounded-lg border border-foreground/12 bg-card px-5 py-4 text-right no-underline shadow-xs transition-all hover:border-foreground/30 hover:bg-muted/40 dark:border-white/12 dark:hover:border-white/25"
        >
          <span className="inline-flex items-center gap-1.5 font-mono text-[11px] font-medium uppercase tracking-[0.12em] text-muted-foreground">
            {translate({
              id: "theme.blog.post.paginator.olderPost",
              message: "Older Post",
            })}
            <ArrowRight
              className="size-3.5 transition-transform duration-150 group-hover:translate-x-0.5"
              aria-hidden="true"
            />
          </span>
          <span className="text-sm font-semibold text-foreground transition-colors group-hover:text-accent-ink dark:group-hover:text-accent">
            {nextItem.title}
          </span>
        </Link>
      ) : null}
    </nav>
  );
}
