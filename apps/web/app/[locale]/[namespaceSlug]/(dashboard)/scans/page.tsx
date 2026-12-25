"use client";

import { NamespaceRedirect } from "@/components/namespace-redirect";

const SCANS_TAB = { tab: "scans" };

/**
 * The scans of all sources live on the sources page now, as its Scans tab.
 * Links and bookmarks to /scans land there with the same filters (`status`,
 * …). A single scan keeps its page, /scans/[id].
 */
export default function ScansPage() {
  return <NamespaceRedirect to="/sources" keepQuery set={SCANS_TAB} />;
}
