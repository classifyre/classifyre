import Layout from "@theme/Layout";
import Link from "@docusaurus/Link";
import useDocusaurusContext from "@docusaurus/useDocusaurusContext";
import posts from "@generated/classifyre-marketing-data-plugin/default/posts.json";

import { Button } from "@workspace/ui/components/button";
import { BlogPostCard } from "@site/src/components/blog-post-card";
import { MarketingHead } from "@site/src/components/seo-head";

export default function BlogOverviewPage() {
  const { i18n } = useDocusaurusContext();
  const locale = i18n.currentLocale === "de" ? "de" : "en";
  const de = locale === "de";
  const articleCount = posts.filter((p) => p.section === "articles").length;
  const caseCount = posts.filter((p) => p.section === "cases").length;

  const title = de
    ? "Blog & Fallakten | Classifyre"
    : "Blog and case files | Classifyre";
  const description = de
    ? "Praxisnahe Artikel zu selbst betriebener Data Governance, Zugriffssteuerung, Datenmaskierung und Datenprodukten sowie konkrete Fallbeispiele."
    : "Practical guides on self-hosted data governance, access control, masking, and data products, plus hands-on case files.";

  return (
    <Layout title={title} description={description}>
      <MarketingHead
        title={title}
        description={description}
        enPath="/blog/"
        dePath="/de/blog/"
        locale={locale}
      />
      <main className="mx-auto w-full max-w-6xl px-4 py-10 sm:px-6 sm:py-14 lg:px-8">
        <header className="mb-10 flex flex-wrap items-end justify-between gap-x-8 gap-y-5 border-b border-foreground/12 pb-8 dark:border-white/12">
          <div>
            <h1 className="font-serif text-4xl font-black uppercase tracking-[0.03em] text-foreground sm:text-5xl">
              Blog
            </h1>
            <p className="mt-3 max-w-2xl text-base leading-7 text-muted-foreground sm:text-lg">
              {description}
            </p>
          </div>
          <nav
            aria-label={de ? "Blog-Bereiche" : "Blog sections"}
            className="flex flex-wrap gap-2"
          >
            <Button
              asChild
              variant="outline"
              size="sm"
              className="rounded-md border-foreground/15 bg-card text-foreground hover:bg-muted dark:border-white/15"
            >
              <Link to="/blog/articles/">
                {de
                  ? `Artikel (${articleCount})`
                  : `Articles (${articleCount})`}
              </Link>
            </Button>
            <Button
              asChild
              variant="outline"
              size="sm"
              className="rounded-md border-foreground/15 bg-card text-foreground hover:bg-muted dark:border-white/15"
            >
              <Link to="/blog/cases/">
                {de ? `Fallakten (${caseCount})` : `Case files (${caseCount})`}
              </Link>
            </Button>
          </nav>
        </header>

        <div className="grid grid-cols-1 gap-6 md:grid-cols-2 lg:grid-cols-3">
          {posts.map((post, index) => (
            <div
              key={post.route}
              className={index === 0 ? "md:col-span-2" : undefined}
            >
              <BlogPostCard
                post={post}
                featured={index === 0}
                locale={locale}
              />
            </div>
          ))}
        </div>
      </main>
    </Layout>
  );
}
