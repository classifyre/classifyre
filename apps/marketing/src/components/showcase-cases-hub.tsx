import { useMemo, useState } from "react";
import Link from "@docusaurus/Link";
import {
  ArrowRight,
  ArrowUpRight,
  Layers,
  Mail,
  Search,
  Terminal,
  X,
} from "lucide-react";

import { cn } from "@workspace/ui/lib/utils";
import { MascotPose } from "@site/src/components/mascot-pose";
import { formatPostDate } from "@site/src/components/blog-post-card";
import type { Locale } from "@site/src/lib/locale";
import type { BlogPostSummary } from "@site/src/lib/posts";
import {
  SHOWCASE_CATEGORIES,
  getCategoryDescription,
  getCategoryLabel,
} from "@site/src/lib/showcase-categories";

const SHOWCASE_ORIGIN = "https://showcase.classifyre.com";
const CONTACT_EMAIL = "contact@classifyre.com";

function LivePulseDot({ className }: { className?: string }) {
  return (
    <span className={cn("relative inline-flex size-2 shrink-0", className)}>
      <span className="absolute inline-flex size-full animate-ping rounded-full bg-[#b7ff00] opacity-75" />
      <span className="relative inline-flex size-2 rounded-full bg-[#b7ff00]" />
    </span>
  );
}

function ShowcaseWorkspaceCard({
  post,
  index,
  featured,
  locale,
}: {
  post: BlogPostSummary;
  index: number;
  featured: boolean;
  locale: Locale;
}) {
  const de = locale === "de";
  const slug = post.showcaseSlug ?? post.slug ?? "";
  const liveUrl = `${SHOWCASE_ORIGIN}/${slug}`;
  const orderLabel = String(post.showcaseOrder ?? index + 1).padStart(2, "0");
  const categories = post.showcaseCategories ?? [];
  const systems = post.showcaseSystems ?? [];

  return (
    <article
      className={cn(
        "group relative flex h-full flex-col overflow-hidden rounded-[6px] border-2 border-foreground/85 bg-card transition-all duration-200 hover:-translate-y-0.5 hover:border-foreground hover:shadow-[6px_6px_0_0_#0a0a0a] dark:border-white/25 dark:hover:border-[#b7ff00] dark:hover:shadow-[6px_6px_0_0_#b7ff00]",
        featured && "md:col-span-2",
      )}
    >
      {/* Crisp dossier header bar — zero overlap with cover diagram */}
      <div className="flex flex-wrap items-center justify-between gap-2 border-b-2 border-foreground/85 bg-[#0a0a0a] px-4 py-2 text-white dark:border-white/20">
        <div className="flex flex-wrap items-center gap-2">
          <span className="inline-flex items-center gap-1.5 font-mono text-[11px] font-bold uppercase tracking-[0.16em] text-[#b7ff00]">
            <LivePulseDot />
            {orderLabel}
          </span>
          {categories.map((cat) => (
            <span
              key={cat}
              className="inline-flex items-center border border-[#b7ff00]/60 bg-[#b7ff00] px-2 py-0.5 font-mono text-[10px] font-bold uppercase tracking-[0.14em] text-black"
            >
              {getCategoryLabel(cat, locale)}
            </span>
          ))}
        </div>
        <span className="font-mono text-[10px] uppercase tracking-[0.14em] text-white/65">
          {de ? "Live · Read-Only" : "Live · Read-Only"}
        </span>
      </div>

      {/* Main split body: horizontal on featured card, stacked on standard cards */}
      <div
        className={cn(
          "flex flex-1 flex-col",
          featured && "lg:flex-row",
        )}
      >
        {/* Visual cover panel — uncropped 16:9 */}
        <Link
          to={post.route}
          className={cn(
            "relative flex items-center justify-center overflow-hidden border-b-2 border-foreground/85 bg-[#f5f5f5] no-underline dark:border-white/20",
            featured
              ? "aspect-video w-full lg:w-[54%] lg:shrink-0 lg:border-b-0 lg:border-r-2"
              : "aspect-video w-full",
          )}
        >
          {post.image ? (
            <img
              src={post.image}
              alt={post.title}
              loading={index < 3 ? "eager" : "lazy"}
              decoding="async"
              className="block h-full w-full object-contain transition-transform duration-500 ease-out group-hover:scale-[1.02]"
            />
          ) : null}
        </Link>

        {/* Content + actions */}
        <div className="flex flex-1 flex-col justify-between">
          <div className="space-y-3.5 p-5 sm:p-6">
            {post.showcaseAudience ? (
              <p className="m-0 font-mono text-[11px] font-medium text-muted-foreground">
                {de ? "Für:" : "For:"} {post.showcaseAudience}
              </p>
            ) : null}

            <h3
              className={cn(
                "font-serif font-black uppercase leading-[1.08] tracking-[0.02em] text-foreground",
                featured ? "text-2xl sm:text-[1.75rem]" : "text-xl sm:text-[1.35rem]",
              )}
            >
              <Link
                to={post.route}
                className="text-foreground no-underline transition-colors hover:text-accent-ink dark:hover:text-[#b7ff00]"
              >
                {post.title}
              </Link>
            </h3>

            {post.showcaseQuestion ? (
              <p className="text-[15px] font-semibold leading-6 text-foreground/90">
                {post.showcaseQuestion}
              </p>
            ) : null}

            <p className="line-clamp-3 text-sm leading-6 text-muted-foreground">
              {post.description}
            </p>

            {systems.length > 0 ? (
              <div className="flex flex-wrap gap-1.5 pt-1">
                {systems.slice(0, featured ? 6 : 4).map((sys) => (
                  <span
                    key={sys}
                    className="rounded-[3px] border border-foreground/15 bg-muted/70 px-2 py-0.5 font-mono text-[10px] font-medium text-foreground/80 dark:border-white/15 dark:bg-white/5"
                  >
                    {sys}
                  </span>
                ))}
                {systems.length > (featured ? 6 : 4) ? (
                  <span className="rounded-[3px] border border-foreground/15 bg-muted/70 px-2 py-0.5 font-mono text-[10px] font-medium text-muted-foreground dark:border-white/15">
                    +{systems.length - (featured ? 6 : 4)}
                  </span>
                ) : null}
              </div>
            ) : null}
          </div>

          <div className="flex flex-wrap items-center justify-between gap-2 border-t-2 border-foreground/12 bg-muted/35 px-5 py-3.5 dark:border-white/12 dark:bg-white/[0.02] sm:px-6">
            <Link
              to={post.route}
              className="inline-flex items-center gap-1.5 font-mono text-[11px] font-bold uppercase tracking-[0.12em] text-foreground no-underline transition-colors hover:text-accent-ink dark:hover:text-[#b7ff00]"
            >
              {de ? "Walkthrough lesen" : "Read walkthrough"}
              <ArrowRight
                className="size-3.5 transition-transform duration-200 group-hover:translate-x-1"
                aria-hidden="true"
              />
            </Link>

            <a
              href={liveUrl}
              target="_blank"
              rel="noopener noreferrer"
              className="inline-flex items-center gap-1.5 border-2 border-black bg-[#b7ff00] px-3 py-1.5 font-mono text-[11px] font-bold uppercase tracking-[0.12em] text-black no-underline transition-all duration-150 hover:bg-[#c8ff3d] hover:shadow-[2px_2px_0_0_#0a0a0a]"
            >
              {de ? "Workspace öffnen" : "Open workspace"}
              <ArrowUpRight className="size-3.5" aria-hidden="true" />
            </a>
          </div>
        </div>
      </div>
    </article>
  );
}

function ArchivedCaseCard({
  post,
  locale,
}: {
  post: BlogPostSummary;
  locale: Locale;
}) {
  const de = locale === "de";
  return (
    <Link to={post.route} className="group block h-full no-underline">
      <article className="flex h-full flex-col justify-between overflow-hidden rounded-[6px] border border-foreground/20 bg-card/80 transition-all duration-200 hover:border-foreground/50 hover:shadow-sm dark:border-white/15 dark:hover:border-white/40">
        <div>
          <div className="relative aspect-video w-full overflow-hidden border-b border-foreground/12 bg-black dark:border-white/12">
            {post.image ? (
              <img
                src={post.image}
                alt={post.title}
                loading="lazy"
                decoding="async"
                className="block h-full w-full object-cover opacity-90 transition-all duration-500 group-hover:scale-[1.03] group-hover:opacity-100"
              />
            ) : null}
            <div className="absolute left-3 top-3">
              <span className="inline-flex items-center gap-1.5 border border-white/25 bg-black/85 px-2.5 py-0.5 font-mono text-[10px] font-semibold uppercase tracking-[0.14em] text-white/85 backdrop-blur-xs">
                <span className="size-1.5 rounded-full bg-white/60" />
                {de ? "Auf Anfrage" : "On request"}
              </span>
            </div>
          </div>

          <div className="space-y-2.5 p-5">
            <time
              dateTime={post.date}
              className="block font-mono text-[11px] uppercase tracking-[0.1em] text-muted-foreground"
            >
              {formatPostDate(post.date, locale)}
            </time>
            <h3 className="font-serif text-base font-black uppercase leading-snug tracking-[0.02em] text-foreground transition-colors group-hover:text-accent-ink dark:group-hover:text-[#b7ff00] sm:text-lg">
              {post.title}
            </h3>
            <p className="line-clamp-3 text-sm leading-6 text-muted-foreground">
              {post.description}
            </p>
          </div>
        </div>

        <div className="flex items-center justify-between border-t border-foreground/10 px-5 py-3 dark:border-white/10">
          <span className="inline-flex items-center gap-1.5 font-mono text-[11px] font-semibold uppercase tracking-[0.1em] text-muted-foreground transition-colors group-hover:text-foreground">
            {de ? "Fallakte lesen" : "Read case file"}
            <ArrowRight
              className="size-3.5 transition-transform duration-200 group-hover:translate-x-1"
              aria-hidden="true"
            />
          </span>
        </div>
      </article>
    </Link>
  );
}

export function ShowcaseCasesHub({
  posts,
  locale = "en",
}: {
  posts: BlogPostSummary[];
  locale?: Locale;
}) {
  const de = locale === "de";
  const [selectedCategory, setSelectedCategory] = useState<string>("ALL");
  const [query, setQuery] = useState("");

  const { liveWorkspaces, retiredCases } = useMemo(() => {
    const live = posts
      .filter((p) => Boolean(p.showcaseLive || p.showcaseSlug))
      .sort((a, b) => (a.showcaseOrder ?? 99) - (b.showcaseOrder ?? 99));
    const retired = posts.filter((p) => !p.showcaseLive && !p.showcaseSlug);
    return { liveWorkspaces: live, retiredCases: retired };
  }, [posts]);

  const categoryCounts = useMemo(() => {
    const counts: Record<string, number> = { ALL: liveWorkspaces.length };
    for (const cat of SHOWCASE_CATEGORIES) {
      counts[cat.id] = liveWorkspaces.filter((w) =>
        (w.showcaseCategories ?? []).includes(cat.id),
      ).length;
    }
    return counts;
  }, [liveWorkspaces]);

  const filteredWorkspaces = useMemo(() => {
    const q = query.trim().toLowerCase();
    return liveWorkspaces.filter((ws) => {
      const catMatch =
        selectedCategory === "ALL" ||
        (ws.showcaseCategories ?? []).includes(selectedCategory);
      if (!catMatch) return false;
      if (!q) return true;
      const haystack = [
        ws.title,
        ws.description,
        ws.showcaseQuestion ?? "",
        ws.showcaseAudience ?? "",
        ...(ws.showcaseSystems ?? []),
        ...(ws.showcaseCategories ?? []),
        ...(ws.tags ?? []),
      ]
        .join(" ")
        .toLowerCase();
      return haystack.includes(q);
    });
  }, [liveWorkspaces, selectedCategory, query]);

  const isFiltered = selectedCategory !== "ALL" || query.trim().length > 0;
  const deployHref = de ? "/de/get/" : "/get/";
  const blogHref = de ? "/de/blog/" : "/blog/";

  return (
    <main className="mx-auto w-full max-w-6xl px-4 pb-16 sm:px-6 lg:px-8">
      {/* ── 1. FULL-BLEED BRUTALIST HERO ──────────────────────────────────── */}
      <section
        aria-labelledby="showcase-hub-title"
        className="cl-bleed relative overflow-hidden border-b-2 border-foreground/20 bg-[#0a0a0a] text-white"
      >
        {/* Subtle technical grid */}
        <div className="landing-grid absolute inset-0 opacity-25" />

        {/* Generated architectural evidence-desk editorial illustration on right */}
        <div
          aria-hidden="true"
          className="pointer-events-none absolute inset-y-0 right-0 hidden w-full lg:block lg:w-[68%]"
        >
          <img
            src="/blog/assets/showcase/hub-hero-art.webp"
            alt=""
            className="h-full w-full object-cover object-right opacity-55"
          />
          <div className="absolute inset-0 bg-gradient-to-r from-[#0a0a0a] via-[#0a0a0a]/65 to-transparent" />
          <div className="absolute inset-x-0 bottom-0 h-24 bg-gradient-to-t from-[#0a0a0a] to-transparent" />
        </div>

        <div className="relative mx-auto max-w-6xl px-4 py-12 sm:px-6 sm:py-16 lg:px-8 lg:py-20">
          <div className="flex flex-col gap-10 lg:flex-row lg:items-end lg:justify-between">
            <div className="max-w-2xl space-y-6">
              <div className="flex flex-wrap items-center gap-2.5">
                <span className="inline-flex items-center gap-2 border-2 border-[#b7ff00] bg-[#b7ff00] px-2.5 py-1 font-mono text-[11px] font-bold uppercase tracking-[0.18em] text-black">
                  <span className="size-2 rounded-full bg-black" />
                  {de
                    ? `Live-Showcase · ${liveWorkspaces.length} Workspaces`
                    : `Live Showcase · ${liveWorkspaces.length} Workspaces`}
                </span>
                <span className="inline-flex items-center gap-1.5 border border-white/25 bg-black/70 px-2.5 py-1 font-mono text-[10px] font-semibold uppercase tracking-[0.16em] text-white/80">
                  <LivePulseDot />
                  {de ? "Ohne Anmeldung · Read-Only" : "No Sign-Up · Read-Only"}
                </span>
              </div>

              <h1
                id="showcase-hub-title"
                className="font-hero text-[clamp(3.2rem,8.5vw,6.2rem)] font-normal uppercase leading-[0.88] tracking-[0.01em] text-white"
              >
                {de ? (
                  <>
                    Sehen Sie es im Einsatz,{" "}
                    <span className="text-[#b7ff00]">
                      bevor Sie es installieren
                    </span>
                  </>
                ) : (
                  <>
                    See it working{" "}
                    <span className="text-[#b7ff00]">
                      before you install it
                    </span>
                  </>
                )}
              </h1>

              <p className="max-w-xl text-base leading-7 text-white/82 sm:text-lg sm:leading-8">
                {de
                  ? "Echte Server, echte Abfragen, echte Maskierung — ohne Konto und ohne Vertriebsgespräch. Jeder der zwölf Live-Workspaces spielt eine typische Governance-Situation durch: von Salesforce und Konzernberichten bis zu KI-Assistenten über MCP, Betriebsrat-DSGVO, über 40 Dateiformaten und Datenprodukten mit Versionen und dbt."
                  : "Real servers, real queries, real masking — nothing to sign up for. Each of the twelve live workspaces plays through a typical business governance setup from start to finish: from Salesforce and group finance to AI assistants over MCP, works-council DSGVO, over forty file formats, and data products with versions and dbt."}
              </p>

              <div className="flex flex-wrap items-center gap-3 pt-1">
                <a
                  href={SHOWCASE_ORIGIN}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="inline-flex items-center gap-2 border-2 border-[#b7ff00] bg-[#b7ff00] px-5 py-3 font-mono text-xs font-bold uppercase tracking-[0.14em] text-black no-underline transition-all hover:bg-[#ccff4d] hover:shadow-[4px_4px_0_0_rgba(255,255,255,0.28)]"
                >
                  {de
                    ? "showcase.classifyre.com öffnen"
                    : "Open showcase.classifyre.com"}
                  <ArrowUpRight className="size-4" aria-hidden="true" />
                </a>

                <Link
                  to={deployHref}
                  className="inline-flex items-center gap-2 border-2 border-white/35 bg-black/75 px-5 py-3 font-mono text-xs font-bold uppercase tracking-[0.14em] text-white no-underline transition-colors hover:border-[#b7ff00] hover:text-[#b7ff00]"
                >
                  <Terminal className="size-4" aria-hidden="true" />
                  {de ? "Selbst betreiben (Apache-2.0)" : "Self-host (Apache-2.0)"}
                </Link>
              </div>
            </div>

            {/* Mr. Fyre standing on the right edge on desktop */}
            <div className="hidden shrink-0 lg:flex lg:flex-col lg:items-end">
              <MascotPose
                pose="present"
                flip
                eager
                alt={
                  de
                    ? "Mr. Fyre zeigt auf die zwölf Live-Workspaces der Classifyre-Showcase"
                    : "Mr. Fyre presenting the twelve live Classifyre showcase workspaces"
                }
                className="h-64 w-64 drop-shadow-[0_12px_24px_rgba(0,0,0,0.85)] xl:h-72 xl:w-72"
              />
            </div>
          </div>

          {/* Evidence telemetry strip */}
          <dl className="mt-10 grid grid-cols-2 gap-3 border-t border-white/15 pt-6 sm:grid-cols-4">
            <div className="border-l-2 border-[#b7ff00] pl-3">
              <dt className="font-mono text-[10px] uppercase tracking-[0.16em] text-white/55">
                {de ? "Live-Workspaces" : "Live workspaces"}
              </dt>
              <dd className="mt-0.5 font-mono text-sm font-bold text-white">
                {de ? "12 vollständige Setups" : "12 complete setups"}
              </dd>
            </div>
            <div className="border-l-2 border-white/25 pl-3">
              <dt className="font-mono text-[10px] uppercase tracking-[0.16em] text-white/55">
                {de ? "Dateiformate" : "File formats"}
              </dt>
              <dd className="mt-0.5 font-mono text-sm font-bold text-white">
                {de ? "40+ Formate, 1 Scan" : "40+ formats, 1 scan"}
              </dd>
            </div>
            <div className="border-l-2 border-white/25 pl-3">
              <dt className="font-mono text-[10px] uppercase tracking-[0.16em] text-white/55">
                {de ? "Zugang" : "Access"}
              </dt>
              <dd className="mt-0.5 font-mono text-sm font-bold text-white">
                {de ? "Pausiert & Read-Only" : "Paused & read-only"}
              </dd>
            </div>
            <div className="border-l-2 border-white/25 pl-3">
              <dt className="font-mono text-[10px] uppercase tracking-[0.16em] text-white/55">
                {de ? "Lizenz" : "License"}
              </dt>
              <dd className="mt-0.5 font-mono text-sm font-bold text-white">
                Apache-2.0
              </dd>
            </div>
          </dl>
        </div>
      </section>

      {/* ── 2. FILTER BAR & WORKSPACE GRID ────────────────────────────────── */}
      <section aria-labelledby="live-workspaces-heading" className="pt-10 sm:pt-14">
        <div className="mb-8 flex flex-col gap-5 lg:flex-row lg:items-end lg:justify-between">
          <div className="space-y-2">
            <span className="inline-flex items-center gap-2 font-mono text-[11px] font-bold uppercase tracking-[0.16em] text-accent-ink dark:text-[#b7ff00]">
              <Layers className="size-3.5" aria-hidden="true" />
              {de ? "Nach Thema filtern" : "Filter by topic"}
            </span>
            <h2
              id="live-workspaces-heading"
              className="font-serif text-2xl font-black uppercase tracking-[0.03em] text-foreground sm:text-4xl"
            >
              {de
                ? "Zwölf typische Governance-Szenarien — live prüfbar"
                : "Twelve typical governance setups — open to inspect"}
            </h2>
          </div>

          {/* Search box */}
          <div className="relative w-full max-w-sm">
            <Search
              className="pointer-events-none absolute left-3 top-1/2 size-4 -translate-y-1/2 text-muted-foreground"
              aria-hidden="true"
            />
            <input
              type="search"
              value={query}
              onChange={(e) => setQuery(e.target.value)}
              placeholder={
                de
                  ? "Suchen: Salesforce, MCP, DSGVO, Iceberg…"
                  : "Filter: Salesforce, MCP, NIS2, Iceberg…"
              }
              aria-label={
                de ? "Workspaces durchsuchen" : "Filter showcase workspaces"
              }
              className="w-full rounded-[4px] border-2 border-foreground/25 bg-card py-2.5 pl-9 pr-9 font-mono text-xs text-foreground placeholder:text-muted-foreground focus:border-foreground focus:outline-none dark:border-white/25 dark:focus:border-[#b7ff00]"
            />
            {query ? (
              <button
                type="button"
                onClick={() => setQuery("")}
                aria-label={de ? "Suche zurücksetzen" : "Clear filter"}
                className="absolute right-2.5 top-1/2 -translate-y-1/2 rounded p-1 text-muted-foreground hover:text-foreground"
              >
                <X className="size-3.5" />
              </button>
            ) : null}
          </div>
        </div>

        {/* Category Filter Tabs */}
        <div
          role="tablist"
          aria-label={de ? "Themen-Kategorien" : "Topic categories"}
          className="mb-4 flex flex-wrap gap-2"
        >
          <button
            type="button"
            role="tab"
            aria-selected={selectedCategory === "ALL"}
            onClick={() => setSelectedCategory("ALL")}
            className={cn(
              "inline-flex items-center gap-2 rounded-[4px] border-2 px-3.5 py-2 font-mono text-[11px] font-bold uppercase tracking-[0.12em] transition-all",
              selectedCategory === "ALL"
                ? "border-black bg-[#b7ff00] text-black shadow-[3px_3px_0_0_#0a0a0a] dark:border-[#b7ff00] dark:shadow-none"
                : "border-foreground/20 bg-card text-foreground hover:border-foreground dark:border-white/20 dark:hover:border-white/60",
            )}
          >
            {de ? "Alle" : "All"}
            <span className="rounded bg-black/10 px-1.5 py-0.5 text-[10px]">
              {categoryCounts.ALL ?? 0}
            </span>
          </button>

          {SHOWCASE_CATEGORIES.map((cat) => {
            const active = selectedCategory === cat.id;
            const count = categoryCounts[cat.id] ?? 0;
            return (
              <button
                key={cat.id}
                type="button"
                role="tab"
                aria-selected={active}
                onClick={() => setSelectedCategory(cat.id)}
                className={cn(
                  "inline-flex items-center gap-2 rounded-[4px] border-2 px-3.5 py-2 font-mono text-[11px] font-bold uppercase tracking-[0.12em] transition-all",
                  active
                    ? "border-black bg-[#b7ff00] text-black shadow-[3px_3px_0_0_#0a0a0a] dark:border-[#b7ff00] dark:shadow-none"
                    : "border-foreground/20 bg-card text-foreground hover:border-foreground dark:border-white/20 dark:hover:border-white/60",
                )}
              >
                {cat.label[locale]}
                <span className="rounded bg-black/10 px-1.5 py-0.5 text-[10px]">
                  {count}
                </span>
              </button>
            );
          })}
        </div>

        {/* Category lede when filtered */}
        {selectedCategory !== "ALL" ? (
          <p className="mb-8 border-l-4 border-[#b7ff00] bg-muted/60 px-4 py-2.5 text-sm leading-6 text-foreground/85 dark:bg-white/5">
            {getCategoryDescription(selectedCategory, locale)}
          </p>
        ) : (
          <p className="mb-8 text-sm text-muted-foreground">
            {de
              ? "Server, Datenbanken, Dateien, Abfragen und Ansichten sind echt — einschließlich Live-Salesforce und Databricks. Firmen und Personen wurden für diese Workspaces erstellt und gehören niemandem; Besucher lesen nur (pausiert & schreibgeschützt)."
              : "Servers, databases, files, queries, and screens are real — including live Salesforce and Databricks. The organisations and people are modeled on common setups and belong to no one; workspaces stay paused and read-only for visitors."}
          </p>
        )}

        {/* Bento Workspace Grid */}
        {filteredWorkspaces.length > 0 ? (
          <div className="grid grid-cols-1 gap-6 md:grid-cols-2">
            {filteredWorkspaces.map((ws, idx) => (
              <ShowcaseWorkspaceCard
                key={ws.route}
                post={ws}
                index={idx}
                featured={!isFiltered && idx === 0}
                locale={locale}
              />
            ))}
          </div>
        ) : (
          <div className="rounded-[6px] border-2 border-dashed border-foreground/30 bg-muted/40 px-6 py-12 text-center">
            <p className="font-serif text-lg font-black uppercase text-foreground">
              {de ? "Kein passender Workspace" : "No matching workspace"}
            </p>
            <p className="mt-2 text-sm text-muted-foreground">
              {de
                ? "Versuchen Sie ein anderes Stichwort oder setzen Sie den Themenfilter zurück."
                : "Try another keyword or reset the topic filter."}
            </p>
            <button
              type="button"
              onClick={() => {
                setSelectedCategory("ALL");
                setQuery("");
              }}
              className="mt-4 inline-flex items-center gap-1.5 border-2 border-black bg-[#b7ff00] px-4 py-2 font-mono text-xs font-bold uppercase tracking-[0.12em] text-black"
            >
              {de ? "Alle anzeigen" : "Show all twelve"}
            </button>
          </div>
        )}
      </section>

      {/* ── 3. EXECUTIVE AT-A-GLANCE MATRIX (SEO / GEO GOLD) ─────────────── */}
      <section
        aria-labelledby="at-a-glance-heading"
        className="mt-16 border-t-2 border-foreground/15 pt-12 dark:border-white/15"
      >
        <div className="mb-6 flex flex-wrap items-end justify-between gap-4">
          <div className="space-y-2">
            <span className="inline-flex items-center border-2 border-black bg-[#b7ff00] px-2.5 py-0.5 font-mono text-[10px] font-bold uppercase tracking-[0.18em] text-black">
              {de ? "Auf einen Blick" : "At a glance"}
            </span>
            <h2
              id="at-a-glance-heading"
              className="font-serif text-2xl font-black uppercase tracking-[0.03em] text-foreground sm:text-3xl"
            >
              {de
                ? "Welcher Workspace beantwortet welche Frage?"
                : "Which workspace answers which business question?"}
            </h2>
          </div>
          <Link
            to={blogHref}
            className="font-mono text-xs font-semibold uppercase tracking-[0.12em] text-muted-foreground no-underline hover:text-foreground"
          >
            {de ? "Alle Publikationen →" : "All publications →"}
          </Link>
        </div>

        <div className="overflow-x-auto rounded-[6px] border-2 border-foreground/85 bg-card dark:border-white/20">
          <table className="m-0 w-full border-collapse text-left text-sm">
            <thead>
              <tr className="border-b-2 border-foreground/85 bg-[#0a0a0a] font-mono text-[11px] uppercase tracking-[0.12em] text-white dark:border-white/20">
                <th className="px-4 py-3 font-bold">
                  {de ? "Workspace" : "Workspace"}
                </th>
                <th className="px-4 py-3 font-bold">
                  {de ? "Frage, die er beantwortet" : "Question it answers"}
                </th>
                <th className="px-4 py-3 font-bold">
                  {de ? "Spricht an" : "Speaks to"}
                </th>
                <th className="px-4 py-3 font-bold">
                  {de ? "Systeme" : "Systems"}
                </th>
                <th className="px-4 py-3 text-right font-bold">
                  {de ? "Live" : "Live"}
                </th>
              </tr>
            </thead>
            <tbody className="divide-y divide-foreground/12 dark:divide-white/12">
              {liveWorkspaces.map((ws) => {
                const slug = ws.showcaseSlug ?? ws.slug ?? "";
                return (
                  <tr
                    key={ws.route}
                    className="transition-colors hover:bg-muted/60 dark:hover:bg-white/[0.03]"
                  >
                    <td className="px-4 py-3 font-semibold text-foreground">
                      <Link
                        to={ws.route}
                        className="text-foreground underline decoration-accent-ink/60 underline-offset-4 hover:text-accent-ink dark:decoration-[#b7ff00]/60 dark:hover:text-[#b7ff00]"
                      >
                        {ws.title}
                      </Link>
                    </td>
                    <td className="px-4 py-3 text-foreground/85">
                      {ws.showcaseQuestion ?? ws.description}
                    </td>
                    <td className="px-4 py-3 text-muted-foreground">
                      {ws.showcaseAudience ?? "—"}
                    </td>
                    <td className="px-4 py-3 font-mono text-xs text-muted-foreground">
                      {(ws.showcaseSystems ?? []).join(", ")}
                    </td>
                    <td className="whitespace-nowrap px-4 py-3 text-right">
                      <a
                        href={`${SHOWCASE_ORIGIN}/${slug}`}
                        target="_blank"
                        rel="noopener noreferrer"
                        className="inline-flex items-center gap-1 font-mono text-[11px] font-bold uppercase tracking-[0.1em] text-accent-ink no-underline hover:underline dark:text-[#b7ff00]"
                      >
                        {de ? "Öffnen" : "Open"}
                        <ArrowUpRight className="size-3" aria-hidden="true" />
                      </a>
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      </section>

      {/* ── 4. RETIRED / ON-DEMAND CASE FILES (BOTTOM) ────────────────────── */}
      {retiredCases.length > 0 ? (
        <section
          aria-labelledby="retired-cases-heading"
          className="mt-16 border-t-2 border-foreground/15 pt-12 dark:border-white/15"
        >
          <div className="mb-8 flex flex-col gap-4 md:flex-row md:items-end md:justify-between">
            <div className="space-y-2.5">
              <span className="inline-flex items-center gap-2 rounded-full border border-foreground/25 bg-muted px-3 py-1 font-mono text-[10px] font-bold uppercase tracking-[0.16em] text-muted-foreground dark:border-white/20">
                <span className="size-1.5 rounded-full bg-current" />
                {de
                  ? "Frühere Fallakten · Auf Anfrage"
                  : "Earlier case files · On request"}
              </span>
              <h2
                id="retired-cases-heading"
                className="font-serif text-2xl font-black uppercase tracking-[0.03em] text-foreground sm:text-3xl"
              >
                {de
                  ? "Archivierte Workspaces auf Anfrage"
                  : "On-demand case files from earlier showcases"}
              </h2>
              <p className="max-w-2xl text-sm leading-6 text-muted-foreground sm:text-base">
                {de
                  ? "Acht frühere Workspaces (unter anderem Firmenbuch, Nova Manufacturing und weitere) wurden aus der öffentlichen Showcase-Ansicht abgelöst. Die Fallakten bleiben vollständig erhalten — wenn Sie einen davon live sehen möchten, schreiben Sie uns einfach kurz."
                  : "Earlier workspaces (including Nova Manufacturing, Austrian Firmenbuch, and public-corpus investigations) were retired from the public showcase list. Their full write-ups remain here and the workspaces are kept on hand — write to us if you want to inspect one."}
              </p>
            </div>

            <a
              href={`mailto:${CONTACT_EMAIL}?subject=${encodeURIComponent(
                de
                  ? "Anfrage zu einem archivierten Showcase-Workspace"
                  : "Request to view a retired showcase workspace",
              )}`}
              className="inline-flex shrink-0 items-center gap-2 self-start rounded-[4px] border-2 border-foreground/30 bg-card px-4 py-2 font-mono text-[11px] font-bold uppercase tracking-[0.12em] text-foreground no-underline transition-colors hover:border-foreground dark:border-white/25 dark:hover:border-[#b7ff00] dark:hover:text-[#b7ff00] md:self-auto"
            >
              <Mail className="size-3.5" aria-hidden="true" />
              {de ? "Workspace anfragen" : "Request a workspace"}
            </a>
          </div>

          <div className="grid grid-cols-1 gap-6 md:grid-cols-2 lg:grid-cols-3">
            {retiredCases.map((post) => (
              <ArchivedCaseCard key={post.route} post={post} locale={locale} />
            ))}
          </div>
        </section>
      ) : null}

      {/* ── 5. CLOSING CONTACT & SELF-HOST BAND ───────────────────────────── */}
      <section
        aria-labelledby="showcase-closing-heading"
        className="mt-16 overflow-hidden rounded-[8px] border-2 border-foreground bg-[#0a0a0a] text-white shadow-[6px_6px_0_0_#b7ff00]"
      >
        <div className="relative px-6 py-10 sm:px-10 sm:py-12">
          <div className="landing-grid absolute inset-0 opacity-20" />
          <div className="relative flex flex-col gap-8 lg:flex-row lg:items-center lg:justify-between">
            <div className="max-w-2xl space-y-4">
              <span className="inline-flex items-center border-2 border-[#b7ff00] bg-[#b7ff00] px-2.5 py-0.5 font-mono text-[10px] font-bold uppercase tracking-[0.18em] text-black">
                {de ? "Apache-2.0 · Open Source" : "Apache-2.0 · Open Source"}
              </span>
              <h2
                id="showcase-closing-heading"
                className="font-hero text-4xl font-normal uppercase leading-[0.95] tracking-[0.02em] text-white sm:text-5xl"
              >
                {de
                  ? "Auf Ihren eigenen Quellen sehen? Fragen? Schreiben Sie uns."
                  : "Want to see it on your own sources? Questions? Get in touch."}
              </h2>
              <p className="text-base leading-7 text-white/78">
                {de
                  ? "Classifyre ist Open-Source-Data-Governance unter Apache-2.0. Hier wird nichts verkauft — keine Preise, keine Tarife, keine Pilotpakete und kein bezahlter Support. Eine E-Mail an contact@classifyre.com startet keinen Vertriebsprozess, sondern landet direkt beim Entwicklerteam."
                  : "Classifyre is open-source data governance under Apache-2.0. Nothing is for sale: no prices, plans, pilots, or paid support. Writing to contact@classifyre.com reaches the engineers directly and does not start a sales process."}
              </p>

              <div className="flex flex-wrap items-center gap-3 pt-2">
                <a
                  href={`mailto:${CONTACT_EMAIL}?subject=${encodeURIComponent(
                    de
                      ? "Frage zu Classifyre auf unseren eigenen Quellen"
                      : "Question about Classifyre on our own sources",
                  )}`}
                  className="inline-flex items-center gap-2 border-2 border-[#b7ff00] bg-[#b7ff00] px-5 py-3 font-mono text-xs font-bold uppercase tracking-[0.14em] text-black no-underline transition-colors hover:bg-[#ccff4d]"
                >
                  <Mail className="size-4" aria-hidden="true" />
                  {CONTACT_EMAIL}
                </a>
                <Link
                  to={deployHref}
                  className="inline-flex items-center gap-2 border-2 border-white/35 bg-white/5 px-5 py-3 font-mono text-xs font-bold uppercase tracking-[0.14em] text-white no-underline transition-colors hover:border-[#b7ff00] hover:text-[#b7ff00]"
                >
                  <Terminal className="size-4" aria-hidden="true" />
                  {de
                    ? "Mit Docker oder Helm starten"
                    : "Run with Docker or Helm"}
                </Link>
              </div>
            </div>

            <div className="hidden shrink-0 lg:block">
              <MascotPose
                pose="wave"
                flip
                alt={
                  de
                    ? "Mr. Fyre winkt zum Abschied"
                    : "Mr. Fyre waving"
                }
                className="h-48 w-48"
              />
            </div>
          </div>
        </div>
      </section>
    </main>
  );
}
