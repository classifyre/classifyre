import Link from "@docusaurus/Link";
import { ArrowLeft } from "lucide-react";

import { BlogPostCard } from "@site/src/components/blog-post-card";
import { translate } from "@site/src/i18n-data";
import type { Locale } from "@site/src/lib/locale";
import type { BlogPostSummary } from "@site/src/lib/posts";

export function BlogSectionPage({
  eyebrow,
  title,
  description,
  posts,
  locale = "en",
}: {
  eyebrow: string;
  title: string;
  description: string;
  posts: BlogPostSummary[];
  locale?: Locale;
}) {
  return (
    <main className="mx-auto w-full max-w-6xl px-4 py-10 sm:px-6 sm:py-14 lg:px-8">
      <header className="mb-10 border-b border-foreground/12 pb-8 dark:border-white/12">
        <span className="mb-4 inline-flex items-center gap-2 rounded-full border border-foreground/15 bg-muted/60 px-3 py-1 font-mono text-[11px] font-semibold uppercase tracking-[0.14em] text-accent-ink dark:border-white/15 dark:text-accent">
          <span
            aria-hidden="true"
            className="size-1.5 rounded-full bg-current"
          />
          {eyebrow}
        </span>

        <h1 className="max-w-4xl font-serif text-3xl font-black uppercase tracking-[0.03em] text-foreground sm:text-5xl">
          {title}
        </h1>

        <p className="mt-4 max-w-2xl text-base leading-7 text-muted-foreground sm:text-lg">
          {description}
        </p>

        <div className="mt-5">
          <Link
            to={locale === "de" ? "/de/blog/" : "/blog/"}
            className="inline-flex items-center gap-1.5 text-sm font-medium text-muted-foreground no-underline transition-colors hover:text-foreground"
          >
            <ArrowLeft className="size-4" aria-hidden="true" />
            {translate(locale, "blog.backToOverview")}
          </Link>
        </div>
      </header>

      <div className="grid grid-cols-1 gap-6 md:grid-cols-2">
        {posts.map((post, index) => (
          <BlogPostCard
            key={post.route}
            post={post}
            locale={locale}
            featured={index === 0}
          />
        ))}
      </div>
    </main>
  );
}
