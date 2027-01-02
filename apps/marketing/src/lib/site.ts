import { helmInstallLines } from "@workspace/ui/lib/helm-install";
import { softwareVersion } from "@workspace/ui/lib/software-version";
import {
  helmChartRef,
  marketingSiteUrl,
  privacyPolicyUrl,
  releasesLatestUrl,
} from "@workspace/ui/lib/site-links";

import { localePrefix, type Locale } from "@site/src/lib/locale";

/**
 * Marketing-site constants shared by the landing page and its sub-pages.
 * Anything that appears on more than one page lives here so a URL or a
 * version-pinned command is only ever written once.
 */

/** The GitHub release page, shared with the docs site's install pages. */
export { releasesLatestUrl };
export const repoUrl = "https://github.com/classifyre/classifyre";
export const showcaseUrl = "https://showcase.classifyre.com/";
export const contactEmail = "contact@classifyre.com";

/**
 * Showcase link for a locale. The showcase is the web app, which serves the
 * same languages under the same prefixes as this site, so German pages point
 * at the German showcase (`/de/…`). English output is byte-identical to `showcaseUrl`
 * plus `path`, so existing links do not change.
 */
export function showcaseUrlFor(locale: Locale, path = "/"): string {
  const normalized = path.startsWith("/") ? path : `/${path}`;
  return `${showcaseUrl.replace(/\/$/, "")}${localePrefix(locale)}${normalized}`;
}

/**
 * Canonical origin of this site. Shared with the docs site and the app, which
 * link the privacy policy absolutely — see `@workspace/ui/lib/site-links`.
 */
export { marketingSiteUrl, privacyPolicyUrl };

/** Deep content lives on the docs site — marketing pages only point at it. */
export const docs = {
  root: "https://docs.classifyre.com/",
  howItWorks: "https://docs.classifyre.com/how-it-works/",
  inTheApp: "https://docs.classifyre.com/how-it-works/in-the-app/",
  ranking: "https://docs.classifyre.com/how-it-works/ranking-and-semantics/",
  workspaces: "https://docs.classifyre.com/how-it-works/workspaces/",
  autopilot: "https://docs.classifyre.com/agents/",
  agents: "https://docs.classifyre.com/agents/",
  agentsCreating: "https://docs.classifyre.com/agents/creating/",
  agentsSafety: "https://docs.classifyre.com/agents/permissions-and-safety/",
  glossary: "https://docs.classifyre.com/how-it-works/glossary/",
  duplicates: "https://docs.classifyre.com/duplicates/",
  incidents: "https://docs.classifyre.com/investigations/",
  incidentBoard: "https://docs.classifyre.com/investigations/cases/",
  automaticIncidents: "https://docs.classifyre.com/investigations/automatic/",
  hypotheses: "https://docs.classifyre.com/investigations/cases/hypothesis/",
  resolving:
    "https://docs.classifyre.com/investigations/cases/#resolving-an-incident",
  inquiry: "https://docs.classifyre.com/investigations/inquiry/",
  detectors: "https://docs.classifyre.com/detectors/",
  columnSensitivity:
    "https://docs.classifyre.com/detectors/custom-detectors/#column-sensitivity",
  salesforce: "https://docs.classifyre.com/sources/salesforce/",
  hubspot: "https://docs.classifyre.com/sources/hubspot/",
  dynamics365: "https://docs.classifyre.com/sources/dynamics-365/",
  attio: "https://docs.classifyre.com/sources/attio/",
  customDetectors: "https://docs.classifyre.com/detectors/custom-detectors/",
  preBuiltDetectors: "https://docs.classifyre.com/detectors/pre-built/",
  sources: "https://docs.classifyre.com/sources/",
  sourceConfiguration: "https://docs.classifyre.com/sources/configuration/",
  sourceTesting: "https://docs.classifyre.com/sources/testing/",
  sampling: "https://docs.classifyre.com/sources/sampling/",
  deployment: "https://docs.classifyre.com/deployment/",
  docker: "https://docs.classifyre.com/deployment/docker/",
  kubernetes: "https://docs.classifyre.com/deployment/kubernetes/",
  openshift: "https://docs.classifyre.com/deployment/openshift/",
  database: "https://docs.classifyre.com/deployment/database/",
  storage: "https://docs.classifyre.com/deployment/storage/",
  upgrades: "https://docs.classifyre.com/deployment/upgrade-and-versioning/",
  telemetry: "https://docs.classifyre.com/deployment/telemetry/",
  aiProviders: "https://docs.classifyre.com/settings/ai-providers/",
  mcpServer: "https://docs.classifyre.com/settings/mcp-server/",
  dataExport: "https://docs.classifyre.com/data-export/",
  visualSchema: "https://docs.classifyre.com/visual-schema/",
  dataProducts: "https://docs.classifyre.com/data-products/",
  dataProductsCreating:
    "https://docs.classifyre.com/data-products/creating-and-proposing/",
  dataProductsBuilder:
    "https://docs.classifyre.com/data-products/visual-builder-and-ai/",
  dataProductsExternal:
    "https://docs.classifyre.com/data-products/external-data-products/",
  dataProductsGovernance:
    "https://docs.classifyre.com/data-products/governance-and-trust/",
  dataProductsVersioning:
    "https://docs.classifyre.com/data-products/consuming-and-versioning/",
  dataProductsStandards:
    "https://docs.classifyre.com/data-products/odps-and-contracts/",
  dataProductsWorkflow:
    "https://docs.classifyre.com/data-products/workflow-data-products/",
  semanticLayer: "https://docs.classifyre.com/semantic-layer/",
  firstMetric: "https://docs.classifyre.com/semantic-layer/first-metric/",
  metrics: "https://docs.classifyre.com/semantic-layer/metrics/",
  ontology: "https://docs.classifyre.com/semantic-layer/ontology/",
  businessObjects:
    "https://docs.classifyre.com/semantic-layer/business-objects/",
  metricsForAgents: "https://docs.classifyre.com/semantic-layer/ai-agents/",
  ossie: "https://docs.classifyre.com/semantic-layer/apache-ossie/",
  ossieFiles: "https://docs.classifyre.com/semantic-layer/ossie-files-and-api/",
  webhooks: "https://docs.classifyre.com/webhooks/",
  webhookEvents: "https://docs.classifyre.com/webhooks/events/",
  webhookVerify: "https://docs.classifyre.com/webhooks/verify/",
  webhookSecurity: "https://docs.classifyre.com/webhooks/security/",
  webhookChat: "https://docs.classifyre.com/webhooks/chat/",
  dataQuery: "https://docs.classifyre.com/data-query/",
  maskForAgents: "https://docs.classifyre.com/data-query/mask-for-ai-agents/",
  moveFromPurview: "https://docs.classifyre.com/move-from-purview/",
  purviewChecklist: "https://docs.classifyre.com/move-from-purview/checklist/",
  masking: "https://docs.classifyre.com/data-query/#masked-and-hidden-columns",
  rowFilters: "https://docs.classifyre.com/data-query/#filtered-rows",
  whoMayQuery: "https://docs.classifyre.com/data-query/#who-may-query-what",
  sqlConnections: "https://docs.classifyre.com/sql-connections/",
  deltaSharingSource: "https://docs.classifyre.com/sources/delta-sharing/",
  deltaSharingBridge:
    "https://docs.classifyre.com/sql-connections/delta-sharing-bridge/",
  roles: "https://docs.classifyre.com/access/roles/",
  access: "https://docs.classifyre.com/access/",
  organizing: "https://docs.classifyre.com/access/organizing/",
  directory:
    "https://docs.classifyre.com/access/operations/#connecting-a-company-directory",
  lakehouse: "https://docs.classifyre.com/sources/lakehouse/",
  lineage: "https://docs.classifyre.com/sources/lineage/",
  governance: "https://docs.classifyre.com/sources/assets-and-metadata/",
} as const;

/** Marketing routes that live on this site rather than the docs site. */
export const routes = {
  home: "/",
  dataProducts: "/data-products",
  semanticLayer: "/semantic-layer",
  webhooks: "/webhooks",
  get: "/get",
  sources: "/sources",
  support: "/support",
  madeInEurope: "/made-in-europe",
  security: "/security",
  blog: "/blog",
  privacy: "/privacy",
  imprint: "/impressum",
  releaseNotes: "/release-notes",
  incidentResponse: "/use-cases/incident-response",
} as const;

export { helmChartRef };

export const helmInstallCommand = helmInstallLines;

export { softwareVersion };
