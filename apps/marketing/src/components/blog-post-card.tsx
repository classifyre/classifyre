import Link from "@docusaurus/Link";
import { ArrowRight } from "lucide-react";

import { translate } from "@site/src/i18n-data";
import type { Locale } from "@site/src/lib/locale";
import type { BlogPostSummary } from "@site/src/lib/posts";

export function formatPostDate(date: string, locale: Locale = "en"): string {
  const parsed = new Date(date);
  if (Number.isNaN(parsed.getTime())) {
    return date;
  }

  return new Intl.DateTimeFormat(locale === "de" ? "de" : "en", {
    year: "numeric",
    month: "short",
    day: "numeric",
  }).format(parsed);
}

export function BlogPostCard({
  post,
  locale = "en",
  featured = false,
}: {
  post: BlogPostSummary;
  locale?: Locale;
  featured?: boolean;
}) {
  const sectionLabel =
    post.section === "cases"
      ? translate(locale, "blog.caseFile")
      : translate(locale, "blog.article");
  const ctaLabel =
    post.section === "cases"
      ? translate(locale, "blog.openCaseFile")
      : translate(locale, "blog.readArticle");

  return (
    <Link to={post.route} className="group block h-full no-underline">
      <article className="flex h-full flex-col justify-between overflow-hidden rounded-xl border border-foreground/12 bg-card shadow-xs transition-all duration-200 hover:border-foreground/25 hover:shadow-md dark:border-white/12 dark:hover:border-white/25">
        <div>
          <div className="relative aspect-video w-full overflow-hidden border-b border-foreground/10 bg-black dark:border-white/10">
            {post.image ? (
              <img
                src={post.image}
                alt={post.title}
                className="block h-full w-full object-cover transition-transform duration-500 group-hover:scale-[1.03]"
              />
            ) : null}
            <div className="absolute left-3 top-3">
              <span className="inline-flex items-center rounded-md border border-white/15 bg-black/75 px-2.5 py-1 font-mono text-[10px] font-semibold uppercase tracking-[0.12em] text-accent backdrop-blur-sm">
                {sectionLabel}
              </span>
            </div>
          </div>

          <div className="space-y-3 p-5 sm:p-6">
            <div className="flex flex-wrap items-center gap-2 text-xs text-muted-foreground">
              <time
                dateTime={post.date}
                className="font-mono text-[11px] uppercase tracking-[0.1em]"
              >
                {formatPostDate(post.date, locale)}
              </time>
            </div>

            <h3
              className={
                featured
                  ? "font-serif text-xl font-black uppercase leading-snug tracking-[0.02em] text-foreground transition-colors group-hover:text-accent-ink dark:group-hover:text-accent sm:text-2xl"
                  : "font-serif text-lg font-black uppercase leading-snug tracking-[0.02em] text-foreground transition-colors group-hover:text-accent-ink dark:group-hover:text-accent sm:text-xl"
              }
            >
              {post.title}
            </h3>

            <p className="line-clamp-3 text-sm leading-6 text-muted-foreground">
              {post.description}
            </p>
          </div>
        </div>

        <div className="flex items-center justify-between gap-3 border-t border-foreground/8 px-5 py-3.5 dark:border-white/8 sm:px-6">
          <span className="inline-flex items-center gap-1.5 font-mono text-[11px] font-semibold uppercase tracking-[0.1em] text-accent-ink dark:text-accent">
            {ctaLabel}
            <ArrowRight
              className="size-3.5 transition-transform duration-200 group-hover:translate-x-1"
              aria-hidden="true"
            />
          </span>
        </div>
      </article>
    </Link>
  );
}
