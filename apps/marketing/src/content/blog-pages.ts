import de from "@site/src/content/texts/de/blog-pages.json";
import es from "@site/src/content/texts/es/blog-pages.json";
import it from "@site/src/content/texts/it/blog-pages.json";
import fr from "@site/src/content/texts/fr/blog-pages.json";
import sv from "@site/src/content/texts/sv/blog-pages.json";
import pl from "@site/src/content/texts/pl/blog-pages.json";
import { localized, phrase } from "@site/src/content/localized";

/** The words of /blog/, /blog/articles/ and /blog/cases/. */

export const en = {
  overview: {
    title: "Blog",
    lede: "How governed data access works in practice: guides to read, and live workspaces to look into.",
    articles: "Articles",
    cases: "Live showcase",
    newest: "The newest guides.",
    allArticles: phrase<[count: number]>(["count"], "All {{count}} articles"),
    showcaseTitle: "See it before you install it.",
    showcaseLede: phrase<[count: number]>(
      ["count"],
      "{{count}} workspaces with real servers and real queries. Read how each is set up, or open it. No account needed.",
    ),
    allCases: "All workspaces",
    older: "From the archive.",
    olderLede:
      "Earlier case files. Their workspaces are no longer online, but the write-ups are.",
  },
  articles: {
    title: "Articles",
    back: "Blog",
  },
  cases: {
    title: "See it before you install it.",
    lede: phrase<[count: number]>(
      ["count"],
      "{{count}} live workspaces, each a typical setup from start to finish. Real servers, real queries, real masks. No account needed.",
    ),
    open: "Open the showcase",
    self: "Run it yourself",
    gridTitle: "What would you like to see?",
    all: "All",
    topics: "Topics",
    search: "Search",
    searchHint: "Salesforce, MCP, NIS2, Iceberg",
    none: "Nothing fits. Try another word, or show all.",
    reset: "Show all",
    shown: phrase<[count: number, all: number]>(
      ["count", "all"],
      "{{count}} of {{all}} workspaces",
    ),
    audience: "For",
    systems: "With",
    live: "Open the workspace",
    older: "From the archive.",
    olderLede:
      "These workspaces are no longer online, but we kept them. Write to us if you would like to look into one.",
    ask: "Ask for one",
    askSubject: "Classifyre case file",
    endTitle: "Try it with your own data.",
    endSay: "One Docker command, on your own computer.",
  },
};

type Words = typeof en;

export const getBlogPages = localized<Words>(en, { de, es, it, fr, sv, pl });
