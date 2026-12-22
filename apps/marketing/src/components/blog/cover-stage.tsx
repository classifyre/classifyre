import * as React from "react";
import Link from "@docusaurus/Link";

import { Cover } from "@site/src/components/blog/cover";
import { useRounds } from "@site/src/components/poster/machine-box";
import type { BlogPostSummary } from "@site/src/lib/posts";

/**
 * The showcase workspaces, one after the other, large and moving. With
 * `list`, their questions stand beside it, to choose from.
 */
export function CoverStage({
  posts,
  label,
  list = false,
}: {
  posts: readonly BlogPostSummary[];
  label: string;
  list?: boolean;
}) {
  const { box, at, runs, hold, choose } = useRounds(posts.length, 6500, 5000);
  // The one before stays underneath until the new one is there.
  const [last, setLast] = React.useState(at);
  const next = posts[(at + 1) % posts.length]?.image;
  React.useEffect(() => {
    if (next) new Image().src = next;
    const id = window.setTimeout(() => setLast(at), 900);
    return () => window.clearTimeout(id);
  }, [at, next]);
  const post = posts[at];
  if (!post) return null;
  return (
    <div
      ref={box}
      className="bs"
      data-list={list ? "" : undefined}
      data-auto={runs ? "" : undefined}
      style={{ "--hold": `${hold}ms` } as React.CSSProperties}
    >
      <Link to={post.route} className="bs-pic" aria-label={post.title}>
        {posts.map((item, index) =>
          index === at || index === last ? (
            <Cover
              key={item.route}
              src={item.image}
              play={index === at}
              eager
              className={index === at ? "bs-new" : undefined}
            />
          ) : null,
        )}
      </Link>
      {list ? (
        <ul aria-label={label}>
          {posts.map((item, index) => (
            <li key={item.route} data-at={index === at ? "" : undefined}>
              <Link
                to={item.route}
                onPointerEnter={(event) =>
                  event.pointerType === "mouse" && choose(index)
                }
                onFocus={() => choose(index)}
              >
                {item.showcaseQuestion ?? item.title}
              </Link>
            </li>
          ))}
        </ul>
      ) : null}
    </div>
  );
}
