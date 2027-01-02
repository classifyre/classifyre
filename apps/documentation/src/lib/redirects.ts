/**
 * Addresses that moved, with the page that answers them now.
 *
 * Used twice: `docusaurus.config.ts` builds a redirect page for each, which
 * works on any host, and `scripts/finish-build.ts` writes them to
 * `_redirects`, which Cloudflare Pages answers with a 301. Search engines and
 * AI crawlers pass on an old page's links only for the 301.
 */
export const REDIRECTS: ReadonlyArray<{ from: string; to: string }> = [
  { from: "/data-requests", to: "/data-products/" },
  { from: "/shared-datasets", to: "/data-products/" },
  {
    from: "/data-products/ports-and-governance",
    to: "/data-products/governance-and-trust/",
  },
  {
    from: "/how-it-works/connections-and-fingerprints",
    to: "/how-it-works/duplicates-and-similarity/",
  },
  { from: "/investigations/fingerprints", to: "/duplicates/" },
  { from: "/investigations/cases/graph", to: "/investigations/cases/board/" },
  { from: "/duplicates/review-queue", to: "/duplicates/" },
  { from: "/duplicates/patterns", to: "/duplicates/" },
  { from: "/duplicates/pairs", to: "/duplicates/how-matching-works/" },
  { from: "/duplicates/decisions", to: "/duplicates/" },
  { from: "/duplicates/glossary", to: "/duplicates/how-matching-works/" },
  { from: "/duplicates/tuning", to: "/duplicates/settings/" },
  { from: "/flow/investigations", to: "/investigations/" },
  { from: "/flow/investigations/inquiry", to: "/investigations/inquiry/" },
  { from: "/flow/investigations/fingerprints", to: "/duplicates/" },
  { from: "/flow/investigations/cases", to: "/investigations/cases/" },
  {
    from: "/flow/investigations/cases/hypothesis",
    to: "/investigations/cases/hypothesis/",
  },
  {
    from: "/flow/investigations/cases/timeline",
    to: "/investigations/cases/timeline/",
  },
  {
    from: "/flow/investigations/cases/graph",
    to: "/investigations/cases/board/",
  },
  { from: "/flow/investigations/autopilot", to: "/agents/" },
  { from: "/flow/investigations/autopilot/agents", to: "/agents/" },
  { from: "/flow/investigations/autopilot/cycle", to: "/agents/" },
  { from: "/flow/investigations/autopilot/memory", to: "/agents/" },
  { from: "/flow/investigations/autopilot/steering", to: "/agents/" },
  { from: "/flow/investigations/autopilot/flight-recorder", to: "/agents/" },
  { from: "/settings/harness-agents", to: "/settings/ai-providers/" },
  { from: "/settings/harness-tools", to: "/settings/ai-providers/" },
  { from: "/sources/iceberg", to: "/sources/iceberg-rest/" },
  { from: "/sources/sqlite", to: "/sources/file-formats/" },
  { from: "/sources/email", to: "/sources/" },
  { from: "/sources/notion", to: "/sources/" },
  { from: "/sources/reddit", to: "/sources/" },
  { from: "/sources/slack", to: "/sources/" },
  { from: "/sources/wordpress", to: "/sources/" },
  { from: "/sources/youtube", to: "/sources/" },
  { from: "/detectors/spam", to: "/detectors/pre-built/" },
  { from: "/duplicates/ai-agents", to: "/duplicates/" },
  { from: "/how-it-works/autopilot", to: "/agents/" },
  { from: "/how-it-works/connection-map", to: "/how-it-works/explore/" },
  { from: "/investigations/autopilot", to: "/agents/" },
  { from: "/investigations/autopilot/agents", to: "/agents/" },
  { from: "/investigations/autopilot/cycle", to: "/agents/" },
  { from: "/investigations/autopilot/flight-recorder", to: "/agents/" },
  { from: "/investigations/autopilot/memory", to: "/agents/" },
  { from: "/investigations/autopilot/steering", to: "/agents/" },
];
