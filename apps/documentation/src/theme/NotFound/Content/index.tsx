import * as React from "react";
import Link from "@docusaurus/Link";
import { emitAnalyticsEvent } from "@workspace/ui/lib/analytics-events";
import { ArrowLeft, BookOpen, Search } from "lucide-react";

import { NoIndex } from "@site/src/components/no-index";

export default function NotFoundContent() {
  React.useEffect(() => {
    emitAnalyticsEvent("page_not_found", {
      path: window.location.pathname,
      referrer: document.referrer || null,
      surface: "docs",
    });
  }, []);

  return (
    <>
      <NoIndex />
      <main className="mx-auto flex min-h-[60vh] max-w-2xl flex-col items-start justify-center gap-6 px-6 py-20">
        <span className="inline-block border-2 border-border bg-accent px-2.5 py-1 font-mono text-xs font-bold uppercase tracking-[0.14em] text-accent-foreground">
          Error 404
        </span>
        <h1 className="font-serif text-4xl font-black uppercase tracking-[0.06em] text-foreground sm:text-5xl">
          Page not found
        </h1>
        <p className="text-base leading-7 text-muted-foreground">
          The documentation page you requested does not exist or has moved. Try
          searching with{" "}
          <kbd className="rounded border border-border px-1.5 py-0.5 font-mono text-xs">
            ⌘K
          </kbd>{" "}
          or jump back to the documentation home.
        </p>
        <div className="flex flex-wrap gap-3">
          <Link
            to="/"
            className="inline-flex items-center gap-2 rounded-[4px] border-2 border-border bg-accent px-4 py-2 font-mono text-xs font-bold uppercase tracking-[0.1em] text-accent-foreground !no-underline transition-opacity hover:opacity-90"
          >
            <ArrowLeft className="size-4" aria-hidden="true" />
            Docs Home
          </Link>
          <Link
            to="/sources/"
            className="inline-flex items-center gap-2 rounded-[4px] border-2 border-border bg-card px-4 py-2 font-mono text-xs font-bold uppercase tracking-[0.1em] text-foreground !no-underline hover:bg-muted"
          >
            <BookOpen className="size-4" aria-hidden="true" />
            Source Catalog
          </Link>
          <Link
            to="/how-it-works/"
            className="inline-flex items-center gap-2 rounded-[4px] border-2 border-border bg-card px-4 py-2 font-mono text-xs font-bold uppercase tracking-[0.1em] text-foreground !no-underline hover:bg-muted"
          >
            <Search className="size-4" aria-hidden="true" />
            How It Works
          </Link>
        </div>
      </main>
    </>
  );
}
