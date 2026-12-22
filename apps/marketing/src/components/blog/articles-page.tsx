import { PostCard } from "@site/src/components/blog/post-card";
import { TextLink } from "@site/src/components/poster/band";
import { getBlogPages } from "@site/src/content/blog-pages";
import type { Locale } from "@site/src/lib/locale";
import { withLocalePrefix } from "@site/src/lib/locale";
import type { BlogPostSummary } from "@site/src/lib/posts";
import { routes } from "@site/src/lib/site";

/** /blog/articles/: the newest one large, all others in a grid. */
export function ArticlesPage({
  description,
  posts,
  locale,
}: {
  description: string;
  posts: BlogPostSummary[];
  locale: Locale;
}) {
  const words = getBlogPages(locale).articles;
  const [first, ...rest] = posts;
  return (
    <main className="cl-bleed pb bl-page">
      <div className="pb-in">
        <header className="bl-head">
          <h1>{words.title}</h1>
          <div>
            <p className="po-lede">{description}</p>
            <TextLink href={`${withLocalePrefix(locale, routes.blog)}/`}>
              {words.back}
            </TextLink>
          </div>
        </header>
        {first ? (
          <PostCard post={first} locale={locale} large heading="h2" />
        ) : null}
        <div className="bl-grid">
          {rest.map((post) => (
            <PostCard
              key={post.route}
              post={post}
              locale={locale}
              heading="h2"
            />
          ))}
        </div>
      </div>
    </main>
  );
}
