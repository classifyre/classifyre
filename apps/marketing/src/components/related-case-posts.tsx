import posts from "@generated/classifyre-marketing-data-plugin/default/posts.json";
import { PostCard } from "@site/src/components/blog/post-card";
import type { Locale } from "@site/src/lib/locale";
import type { BlogPostSection } from "@site/src/lib/posts";
import { useLocale } from "@site/src/lib/use-locale";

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
  locale: given,
}: RelatedCasePostsProps) {
  const locale = useLocale(given);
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
    <section className="mt-16 border-t-2 border-foreground pt-10">
      <h2 className="bl-more !mt-0">{heading}</h2>
      <div className="bl-grid">
        {related.map((post) => (
          <PostCard key={post.route} post={post} locale={locale} />
        ))}
      </div>
    </section>
  );
}
