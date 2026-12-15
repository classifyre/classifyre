import posts from "@generated/classifyre-marketing-data-plugin/default/posts.json";
import { BlogPostCard } from "@site/src/components/blog-post-card";
import type { Locale } from "@site/src/lib/locale";
import type { BlogPostSection } from "@site/src/lib/posts";

type RelatedCasePostsProps = {
  section: BlogPostSection;
  currentPath: string;
  limit?: number;
  heading?: string;
  locale?: Locale;
};

/**
 * Renders related articles or case studies synchronously from build-time
 * `classifyre-marketing-data-plugin` data (works in both SSR & client hydration).
 */
export function RelatedCasePosts({
  section,
  currentPath,
  limit = 2,
  heading = "More case files",
  locale = "en",
}: RelatedCasePostsProps) {
  const normalizedCurrent = currentPath.replace(/\/$/, "");
  const related = posts
    .filter(
      (post) =>
        post.section === section &&
        post.route.replace(/\/$/, "") !== normalizedCurrent,
    )
    .slice(0, limit);

  if (related.length === 0) return null;

  return (
    <section className="mt-16 border-t-2 border-border pt-12">
      <h2 className="mb-8 font-serif text-3xl font-black uppercase tracking-[0.04em] text-foreground sm:text-4xl">
        {heading}
      </h2>
      <div className="grid grid-cols-1 gap-6 md:grid-cols-2">
        {related.map((post) => (
          <BlogPostCard key={post.route} post={post} locale={locale} />
        ))}
      </div>
    </section>
  );
}
