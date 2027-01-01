import * as React from "react";
import { emitAnalyticsEvent } from "@workspace/ui/lib/analytics-events";
import { siteLocale } from "@site/src/lib/locale";
import { getSite } from "@site/src/content/site";
import Link from "@docusaurus/Link";
import useDocusaurusContext from "@docusaurus/useDocusaurusContext";
import { ArrowLeft, BookOpen } from "lucide-react";

import { NoIndex } from "@site/src/components/no-index";

export default function NotFoundContent() {
  const { i18n } = useDocusaurusContext();
  const locale = siteLocale(i18n.currentLocale);
  const words = getSite(locale).notFound;

  React.useEffect(() => {
    emitAnalyticsEvent("page_not_found", {
      path: window.location.pathname,
      referrer: document.referrer || null,
      surface: "marketing",
      locale,
    });
  }, [locale]);

  return (
    <>
      <NoIndex />
      <main className="mx-auto flex min-h-[60vh] max-w-2xl flex-col items-start justify-center gap-6 px-6 py-20">
        <span className="inline-block border-2 border-border bg-accent px-2.5 py-1 font-mono text-xs font-bold uppercase tracking-[0.14em] text-accent-foreground">
          Error 404
        </span>
        <h1 className="font-serif text-4xl font-black uppercase tracking-[0.06em] text-foreground sm:text-5xl">
          {words.title}
        </h1>
        <p className="text-base leading-7 text-muted-foreground">
          {words.body}
        </p>
        <div className="flex flex-wrap gap-3">
          <Link
            to="/"
            className="inline-flex items-center gap-2 rounded-[4px] border-2 border-border bg-accent px-4 py-2 font-mono text-xs font-bold uppercase tracking-[0.1em] text-accent-foreground !no-underline"
          >
            <ArrowLeft className="size-4" aria-hidden="true" />
            {words.home}
          </Link>
          <Link
            to="/blog/"
            className="inline-flex items-center gap-2 rounded-[4px] border-2 border-border bg-card px-4 py-2 font-mono text-xs font-bold uppercase tracking-[0.1em] text-foreground !no-underline hover:bg-muted"
          >
            <BookOpen className="size-4" aria-hidden="true" />
            Blog
          </Link>
        </div>
      </main>
    </>
  );
}
