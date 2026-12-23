import type { Locale } from "@site/src/lib/locale";

/** The words of /blog/, /blog/articles/ and /blog/cases/. */

const en = {
  overview: {
    title: "Blog",
    lede: "How governed data access works in practice: guides to read, and live workspaces to look into.",
    articles: "Articles",
    cases: "Live showcase",
    newest: "The newest guides.",
    allArticles: (count: number) => `All ${count} articles`,
    showcaseTitle: "See it before you install it.",
    showcaseLede: (count: number) =>
      `${count} workspaces with real servers and real queries. Read how each is set up, or open it. No account needed.`,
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
    lede: (count: number) =>
      `${count} live workspaces, each a typical setup from start to finish. Real servers, real queries, real masks. No account needed.`,
    open: "Open the showcase",
    self: "Run it yourself",
    gridTitle: "What would you like to see?",
    all: "All",
    topics: "Topics",
    search: "Search",
    searchHint: "Salesforce, MCP, NIS2, Iceberg",
    none: "Nothing fits. Try another word, or show all.",
    reset: "Show all",
    shown: (count: number, all: number) => `${count} of ${all} workspaces`,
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

const de: Words = {
  overview: {
    title: "Blog",
    lede: "Wie geregelter Datenzugriff in der Praxis funktioniert: Anleitungen zum Lesen und Workspaces zum Hineinsehen.",
    articles: "Artikel",
    cases: "Live-Showcase",
    newest: "Die neuesten Anleitungen.",
    allArticles: (count) => `Alle ${count} Artikel`,
    showcaseTitle: "Ansehen, bevor Sie es installieren.",
    showcaseLede: (count) =>
      `${count} Workspaces mit echten Servern und echten Abfragen. Lesen Sie, wie jeder aufgebaut ist, oder öffnen Sie ihn. Ohne Konto.`,
    allCases: "Alle Workspaces",
    older: "Aus dem Archiv.",
    olderLede:
      "Frühere Fallakten. Ihre Workspaces sind nicht mehr online, die Berichte schon.",
  },
  articles: {
    title: "Artikel",
    back: "Blog",
  },
  cases: {
    title: "Ansehen, bevor Sie es installieren.",
    lede: (count) =>
      `${count} Live-Workspaces, jeder ein typischer Aufbau von Anfang bis Ende. Echte Server, echte Abfragen, echte Masken. Ohne Konto.`,
    open: "Showcase öffnen",
    self: "Selbst betreiben",
    gridTitle: "Was möchten Sie sehen?",
    all: "Alle",
    topics: "Themen",
    search: "Suchen",
    searchHint: "Salesforce, MCP, NIS2, Iceberg",
    none: "Dazu gibt es nichts. Versuchen Sie ein anderes Wort oder zeigen Sie alle.",
    reset: "Alle zeigen",
    shown: (count, all) => `${count} von ${all} Workspaces`,
    audience: "Für",
    systems: "Mit",
    live: "Workspace öffnen",
    older: "Aus dem Archiv.",
    olderLede:
      "Diese Workspaces sind nicht mehr online, aber wir haben sie aufgehoben. Schreiben Sie uns, wenn Sie einen ansehen möchten.",
    ask: "Einen anfragen",
    askSubject: "Classifyre Fallakte",
    endTitle: "Mit Ihren eigenen Daten ausprobieren.",
    endSay: "Ein Docker-Befehl, auf Ihrem eigenen Rechner.",
  },
};

export function getBlogPages(locale: Locale): Words {
  return locale === "de" ? de : en;
}
