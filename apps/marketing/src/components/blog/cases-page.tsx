import * as React from "react";

import { CoverStage } from "@site/src/components/blog/cover-stage";
import { PostCard } from "@site/src/components/blog/post-card";
import {
  Band,
  BandHead,
  Choices,
  TextLink,
} from "@site/src/components/poster/band";
import { SlabButton } from "@site/src/components/poster/slab-button";
import { getBlogPages } from "@site/src/content/blog-pages";
import type { Locale } from "@site/src/lib/locale";
import { withLocalePrefix } from "@site/src/lib/locale";
import type { BlogPostSummary } from "@site/src/lib/posts";
import {
  SHOWCASE_CATEGORIES,
  getCategoryDescription,
  getCategoryLabel,
} from "@site/src/lib/showcase-categories";
import { contactEmail, routes, showcaseUrlFor } from "@site/src/lib/site";

const ALL = "all";

/** Live workspaces in their order, and the case files that are offline. */
export function sortCases(posts: readonly BlogPostSummary[]) {
  const isLive = (post: BlogPostSummary) =>
    Boolean(post.showcaseLive ?? post.showcaseSlug);
  return {
    live: posts
      .filter(isLive)
      .sort((a, b) => (a.showcaseOrder ?? 99) - (b.showcaseOrder ?? 99)),
    older: posts.filter((post) => !isLive(post)),
  };
}

/** /blog/cases/: every workspace of the showcase, by topic or by word. */
export function CasesPage({
  posts,
  locale,
}: {
  posts: BlogPostSummary[];
  locale: Locale;
}) {
  const words = getBlogPages(locale).cases;
  const [topic, setTopic] = React.useState<string>(ALL);
  const [query, setQuery] = React.useState("");
  const { live, older } = React.useMemo(() => sortCases(posts), [posts]);
  const shown = live.filter((post) => {
    if (topic !== ALL && !post.showcaseCategories?.includes(topic))
      return false;
    const word = query.trim().toLowerCase();
    return (
      !word ||
      [
        post.title,
        post.description,
        post.showcaseQuestion,
        post.showcaseAudience,
        ...(post.showcaseSystems ?? []),
        ...(post.showcaseCategories ?? []),
        ...(post.tags ?? []),
      ]
        .join(" ")
        .toLowerCase()
        .includes(word)
    );
  });

  return (
    <main className="flex w-full flex-col">
      <section
        aria-labelledby="cases-title"
        className="cl-bleed pb bl-hero"
        data-tone="ink"
      >
        <div className="pb-in">
          <div>
            <h1 id="cases-title">{words.title}</h1>
            <p className="po-lede">{words.lede(live.length)}</p>
            <div className="po-actions">
              <SlabButton href={showcaseUrlFor(locale)} tone="accent" external>
                {words.open}
              </SlabButton>
              <SlabButton
                href={`${withLocalePrefix(locale, routes.get)}/`}
                tone="line"
              >
                {words.self}
              </SlabButton>
            </div>
          </div>
          <CoverStage posts={live} label={words.gridTitle} />
        </div>
      </section>

      <Band titleId="cases-grid-title">
        <BandHead id="cases-grid-title" title={words.gridTitle} />
        <div className="bl-tools">
          <Choices
            label={words.topics}
            items={[
              { id: ALL, name: words.all },
              ...SHOWCASE_CATEGORIES.map(({ id }) => ({
                id: id as string,
                name: getCategoryLabel(id, locale),
              })),
            ]}
            value={topic}
            onChange={setTopic}
          />
          <label>
            <span>{words.search}</span>
            <input
              type="search"
              value={query}
              placeholder={words.searchHint}
              onChange={(event) => setQuery(event.target.value)}
            />
          </label>
        </div>
        <p className="bl-topic" aria-live="polite">
          {topic === ALL
            ? words.shown(shown.length, live.length)
            : getCategoryDescription(topic, locale)}
        </p>
        {shown.length ? (
          <div className="bl-grid">
            {shown.map((post) => (
              <PostCard
                key={post.route}
                post={post}
                locale={locale}
                showDate={false}
              >
                <dl>
                  {post.showcaseAudience ? (
                    <div>
                      <dt>{words.audience}</dt>
                      <dd>{post.showcaseAudience}</dd>
                    </div>
                  ) : null}
                  {post.showcaseSystems?.length ? (
                    <div>
                      <dt>{words.systems}</dt>
                      <dd>{post.showcaseSystems.join(", ")}</dd>
                    </div>
                  ) : null}
                </dl>
                <TextLink
                  href={showcaseUrlFor(locale, `/${post.showcaseSlug ?? ""}`)}
                >
                  {words.live}
                </TextLink>
              </PostCard>
            ))}
          </div>
        ) : (
          <div className="bl-none">
            <p>{words.none}</p>
            <button
              type="button"
              onClick={() => {
                setTopic(ALL);
                setQuery("");
              }}
            >
              {words.reset}
            </button>
          </div>
        )}
      </Band>

      <Band titleId="cases-older-title" tone="ink">
        <BandHead
          id="cases-older-title"
          title={words.older}
          lede={words.olderLede}
        >
          <TextLink
            href={`mailto:${contactEmail}?subject=${encodeURIComponent(words.askSubject)}`}
          >
            {words.ask}
          </TextLink>
        </BandHead>
        <div className="bl-grid">
          {older.map((post) => (
            <PostCard key={post.route} post={post} locale={locale} />
          ))}
        </div>
      </Band>

      <Band titleId="cases-end-title" tone="accent">
        <BandHead
          id="cases-end-title"
          title={words.endTitle}
          lede={words.endSay}
        />
        <div className="po-actions">
          <SlabButton href={`${withLocalePrefix(locale, routes.get)}/`}>
            {words.self}
          </SlabButton>
        </div>
      </Band>
    </main>
  );
}
