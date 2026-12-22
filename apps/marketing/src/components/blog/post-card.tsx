import type { ReactNode } from "react";
import Link from "@docusaurus/Link";

import { cn } from "@workspace/ui/lib/utils";

import { Cover } from "@site/src/components/blog/cover";
import type { Locale } from "@site/src/lib/locale";
import type { BlogPostSummary } from "@site/src/lib/posts";

export function formatPostDate(date: string, locale: Locale = "en"): string {
  const parsed = new Date(date);
  if (Number.isNaN(parsed.getTime())) return date;
  return new Intl.DateTimeFormat(locale === "de" ? "de" : "en", {
    year: "numeric",
    month: "long",
    day: "numeric",
  }).format(parsed);
}

/**
 * A post in a grid: its picture, its title in poster type, and one paragraph.
 * The whole card is the link; `children` come after it, with links of their
 * own.
 */
export function PostCard({
  post,
  locale,
  large = false,
  heading: Heading = "h3",
  text,
  showDate = true,
  children,
}: {
  post: BlogPostSummary;
  locale: Locale;
  /** The first of a page: picture and words side by side. */
  large?: boolean;
  heading?: "h2" | "h3";
  /** Instead of the description. */
  text?: string;
  showDate?: boolean;
  children?: ReactNode;
}) {
  return (
    <article data-card="" className={cn("bp", large && "bp-large")}>
      <Cover src={post.image} eager={large} />
      <div className="bp-words">
        <Heading>
          <Link to={post.route}>{post.title}</Link>
        </Heading>
        <p>{text ?? post.description}</p>
        {showDate ? (
          <time dateTime={post.date}>{formatPostDate(post.date, locale)}</time>
        ) : null}
        {children}
      </div>
    </article>
  );
}
