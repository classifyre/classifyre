import { siteLocale } from "@site/src/lib/locale";
import * as React from "react";
import useDocusaurusContext from "@docusaurus/useDocusaurusContext";
import Layout from "@theme/Layout";
import type { Props } from "@theme/BlogLayout";

import { translate } from "@site/src/i18n-data";

/**
 * Clean editorial BlogLayout with generous breathing room and a sticky right
 * TOC rail on desktop — replaces Infima's `col--9 col--offset-1` layout that
 * collapsed under Tailwind v4 cascade layers.
 */
export default function BlogLayout({ toc, children, ...layoutProps }: Props) {
  const { i18n } = useDocusaurusContext();
  const locale = siteLocale(i18n.currentLocale);

  return (
    <Layout {...layoutProps}>
      <div className="mx-auto w-full max-w-[82rem] px-4 py-10 sm:px-6 lg:px-10 lg:py-12">
        {toc ? (
          <div className="grid grid-cols-1 gap-10 xl:grid-cols-[minmax(0,1fr)_16.5rem] xl:gap-14">
            <main className="min-w-0 max-w-4xl">{children}</main>
            <aside className="hidden xl:block">
              <div className="sticky top-24 max-h-[calc(100vh-7.5rem)] overflow-y-auto">
                <p className="mb-3 pl-4 font-mono text-[10px] font-bold uppercase tracking-[0.16em] text-muted-foreground">
                  {translate(locale, "chrome.tocTitle")}
                </p>
                {toc}
              </div>
            </aside>
          </div>
        ) : (
          <main className="mx-auto min-w-0 max-w-6xl">{children}</main>
        )}
      </div>
    </Layout>
  );
}
