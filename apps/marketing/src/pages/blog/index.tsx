import Layout from "@theme/Layout";
import Link from "@docusaurus/Link";
import useDocusaurusContext from "@docusaurus/useDocusaurusContext";
import { ArrowRight, ArrowUpRight } from "lucide-react";
import posts from "@generated/classifyre-marketing-data-plugin/default/posts.json";

import { Button } from "@workspace/ui/components/button";
import { BlogPostCard } from "@site/src/components/blog-post-card";
import { MarketingHead } from "@site/src/components/seo-head";
import type { BlogPostSummary } from "@site/src/lib/posts";

export default function BlogOverviewPage() {
  const { i18n } = useDocusaurusContext();
  const locale = i18n.currentLocale === "de" ? "de" : "en";
  const de = locale === "de";
  const allPosts = posts as BlogPostSummary[];
  const articles = allPosts.filter((p) => p.section === "articles");
  const liveShowcase = allPosts
    .filter((p) => p.section === "cases" && Boolean(p.showcaseLive || p.showcaseSlug))
    .sort((a, b) => (a.showcaseOrder ?? 99) - (b.showcaseOrder ?? 99));
  const archivedCases = allPosts.filter(
    (p) => p.section === "cases" && !p.showcaseLive && !p.showcaseSlug,
  );
  const articleCount = articles.length;
  const caseCount = liveShowcase.length + archivedCases.length;

  // Keep /blog/ balanced: show articles + archived cases chronologically below the featured Showcase strip.
  const editorialPosts = [...articles, ...archivedCases].sort(
    (a, b) => new Date(b.date).getTime() - new Date(a.date).getTime(),
  );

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
              className="rounded-md border-2 border-black bg-[#b7ff00] font-semibold text-black hover:bg-[#ccff4d]"
            >
              <Link to="/blog/cases/">
                {de
                  ? `Live-Showcase & Fallakten (${caseCount})`
                  : `Live showcase & cases (${caseCount})`}
              </Link>
            </Button>
          </nav>
        </header>

        {/* Featured Live Showcase Strip */}
        {liveShowcase.length > 0 ? (
          <section
            aria-labelledby="blog-showcase-strip"
            className="mb-12 overflow-hidden rounded-[6px] border-2 border-foreground bg-[#0a0a0a] p-6 text-white shadow-[5px_5px_0_0_#b7ff00] sm:p-8"
          >
            <div className="flex flex-col gap-4 md:flex-row md:items-end md:justify-between">
              <div className="space-y-2">
                <span className="inline-flex items-center gap-2 bg-[#b7ff00] px-2.5 py-0.5 font-mono text-[10px] font-bold uppercase tracking-[0.18em] text-black">
                  {de
                    ? `${liveShowcase.length} Live-Workspaces · Ohne Anmeldung`
                    : `${liveShowcase.length} Live Workspaces · No Sign-Up`}
                </span>
                <h2
                  id="blog-showcase-strip"
                  className="font-hero text-3xl font-normal uppercase leading-none tracking-[0.02em] text-white sm:text-4xl"
                >
                  {de
                    ? "Sehen Sie Classifyre im Einsatz, bevor Sie es installieren"
                    : "See Classifyre working before you install it"}
                </h2>
                <p className="max-w-2xl text-sm leading-6 text-white/75">
                  {de
                    ? "Salesforce, Konzernreporting, Partner-Sharing, KI & MCP, Betriebsrat-DSGVO, NIS2-Lieferantenrisiko, Lakehouses und über 40 Dateiformate — jeder Workspace hat einen eigenen Walkthrough und lässt sich live öffnen."
                    : "Salesforce, group reporting, partner sharing, AI & MCP, works-council GDPR, NIS2 supplier risk, lakehouses, and 40+ file types — each workspace has a full walkthrough and opens live."}
                </p>
              </div>
              <div className="flex flex-wrap gap-2.5">
                <Link
                  to="/blog/cases/"
                  className="inline-flex items-center gap-1.5 border-2 border-[#b7ff00] bg-[#b7ff00] px-4 py-2 font-mono text-[11px] font-bold uppercase tracking-[0.14em] text-black no-underline hover:bg-[#ccff4d]"
                >
                  {de ? "Alle 12 Workspaces" : "Explore all 12"}
                  <ArrowRight className="size-3.5" aria-hidden="true" />
                </Link>
                <a
                  href="https://showcase.classifyre.com"
                  target="_blank"
                  rel="noopener noreferrer"
                  className="inline-flex items-center gap-1.5 border-2 border-white/30 px-4 py-2 font-mono text-[11px] font-bold uppercase tracking-[0.14em] text-white no-underline hover:border-[#b7ff00] hover:text-[#b7ff00]"
                >
                  showcase.classifyre.com
                  <ArrowUpRight className="size-3.5" aria-hidden="true" />
                </a>
              </div>
            </div>

            <div className="mt-6 grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-3">
              {liveShowcase.slice(0, 6).map((ws) => (
                <Link
                  key={ws.route}
                  to={ws.route}
                  className="group flex flex-col justify-between rounded-[4px] border border-white/15 bg-white/[0.04] p-4 no-underline transition-colors hover:border-[#b7ff00] hover:bg-white/[0.08]"
                >
                  <div>
                    <span className="font-mono text-[10px] font-bold uppercase tracking-[0.14em] text-[#b7ff00]">
                      {String(ws.showcaseOrder ?? "").padStart(2, "0")} ·{" "}
                      {(ws.showcaseCategories ?? [])[0] ?? "Showcase"}
                    </span>
                    <h3 className="mt-1.5 font-serif text-base font-black uppercase leading-snug text-white group-hover:text-[#b7ff00]">
                      {ws.title}
                    </h3>
                    {ws.showcaseQuestion ? (
                      <p className="mt-1 line-clamp-2 text-xs leading-5 text-white/70">
                        {ws.showcaseQuestion}
                      </p>
                    ) : null}
                  </div>
                </Link>
              ))}
            </div>
          </section>
        ) : null}

        <div className="grid grid-cols-1 gap-6 md:grid-cols-2 lg:grid-cols-3">
          {editorialPosts.map((post, index) => (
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
