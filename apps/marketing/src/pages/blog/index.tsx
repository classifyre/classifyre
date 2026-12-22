import Layout from "@theme/Layout";
import useDocusaurusContext from "@docusaurus/useDocusaurusContext";
import posts from "@generated/classifyre-marketing-data-plugin/default/posts.json";

import { sortCases } from "@site/src/components/blog/cases-page";
import { CoverStage } from "@site/src/components/blog/cover-stage";
import { PostCard } from "@site/src/components/blog/post-card";
import { Band, BandHead } from "@site/src/components/poster/band";
import { SlabButton } from "@site/src/components/poster/slab-button";
import { MarketingHead } from "@site/src/components/seo-head";
import { getBlogPages } from "@site/src/content/blog-pages";
import { withLocalePrefix } from "@site/src/lib/locale";
import type { BlogPostSummary } from "@site/src/lib/posts";
import { showcaseUrlFor } from "@site/src/lib/site";

/** Newest guides first, then the live workspaces, then the archive. */
export default function BlogOverviewPage() {
  const { i18n } = useDocusaurusContext();
  const locale = i18n.currentLocale === "de" ? "de" : "en";
  const de = locale === "de";
  const words = getBlogPages(locale).overview;
  const all = posts as BlogPostSummary[];
  const articles = all.filter((post) => post.section === "articles");
  const { live, older } = sortCases(
    all.filter((post) => post.section === "cases"),
  );
  const [first, ...rest] = articles;
  const articlesHref = `${withLocalePrefix(locale, "/blog/articles")}/`;
  const casesHref = `${withLocalePrefix(locale, "/blog/cases")}/`;

  const title = de
    ? "Blog & Live-Showcase | Classifyre"
    : "Blog & Live Showcase | Classifyre";
  const description = de
    ? "Praxisnahe Artikel zu selbst betriebener Data Governance, Zugriffssteuerung, Datenmaskierung und Datenprodukten sowie zwölf live prüfbare Showcase-Workspaces."
    : "Practical guides on self-hosted data governance, access control, masking, and data products, plus twelve live showcase workspaces.";

  return (
    <Layout>
      <MarketingHead
        title={title}
        description={description}
        enPath="/blog/"
        dePath="/de/blog/"
        locale={locale}
      />
      <main className="flex w-full flex-col">
        <section aria-labelledby="blog-title" className="cl-bleed pb bl-page">
          <div className="pb-in">
            <header className="bl-head">
              <h1 id="blog-title">{words.title}</h1>
              <div>
                <p className="po-lede">{words.lede}</p>
                <div className="po-actions">
                  <SlabButton href={articlesHref} tone="line">
                    {words.articles}
                  </SlabButton>
                  <SlabButton href={casesHref} tone="accent">
                    {words.cases}
                  </SlabButton>
                </div>
              </div>
            </header>
            {first ? (
              <PostCard post={first} locale={locale} large heading="h2" />
            ) : null}
            <h2 className="bl-more">{words.newest}</h2>
            <div className="bl-grid">
              {rest.slice(0, 6).map((post) => (
                <PostCard key={post.route} post={post} locale={locale} />
              ))}
            </div>
            <div className="po-actions">
              <SlabButton href={articlesHref}>
                {words.allArticles(articles.length)}
              </SlabButton>
            </div>
          </div>
        </section>

        <Band titleId="blog-showcase-title" tone="ink">
          <BandHead
            id="blog-showcase-title"
            title={words.showcaseTitle}
            lede={words.showcaseLede(live.length)}
          />
          <CoverStage posts={live} label={words.cases} list />
          <div className="po-actions">
            <SlabButton href={casesHref} tone="accent">
              {words.allCases}
            </SlabButton>
            <SlabButton href={showcaseUrlFor(locale)} tone="line" external>
              showcase.classifyre.com
            </SlabButton>
          </div>
        </Band>

        <Band titleId="blog-older-title">
          <BandHead
            id="blog-older-title"
            title={words.older}
            lede={words.olderLede}
          />
          <div className="bl-grid">
            {older.map((post) => (
              <PostCard key={post.route} post={post} locale={locale} />
            ))}
          </div>
        </Band>
      </main>
    </Layout>
  );
}
