import type { SidebarsConfig } from "@docusaurus/plugin-content-docs";
import { isEngineSourceType } from "@workspace/schemas/engine-sources";
import { getAllSourceDocs } from "@workspace/schemas/source-docs";
import { getAllDetectorDocs } from "@workspace/schemas/detector-docs";

const sourceItems = (engines: boolean) =>
  getAllSourceDocs()
    .filter((source) => isEngineSourceType(source.sourceType) === engines)
    .sort((a, b) => a.label.localeCompare(b.label))
    .map((source) => ({
      type: "doc" as const,
      id: `sources/${source.slug}`,
      label: source.label,
    }));

const preBuiltDetectorItems = getAllDetectorDocs()
  .slice()
  .sort((a, b) => a.label.localeCompare(b.label))
  .map((detector) => ({
    type: "doc" as const,
    id: `detectors/pre-built/${detector.slug}`,
    label: detector.label,
  }));

const sidebars: SidebarsConfig = {
  docsSidebar: [
    {
      type: "doc",
      id: "index",
      label: "Welcome",
    },
    {
      type: "category",
      label: "How It Works",
      link: { type: "doc", id: "how-it-works/index" },
      items: [
        "how-it-works/workspaces",
        "how-it-works/in-the-app",
        "how-it-works/documents-to-findings",
        "how-it-works/ranking-and-semantics",
        "how-it-works/duplicates-and-similarity",
        "how-it-works/explore",
        "how-it-works/investigating",
        "how-it-works/glossary",
      ],
    },
    {
      type: "category",
      label: "Install & Deploy",
      link: { type: "doc", id: "deployment/index" },
      items: [
        "deployment/docker",
        "deployment/kubernetes",
        "deployment/openshift",
        "deployment/database",
        "deployment/storage",
        "deployment/email",
        "deployment/upgrade-and-versioning",
        "deployment/verify-a-release",
        "deployment/analytics",
        "deployment/telemetry",
      ],
    },
    {
      type: "category",
      label: "Move from Purview",
      link: { type: "doc", id: "move-from-purview/index" },
      items: ["move-from-purview/checklist"],
    },
    {
      type: "category",
      label: "Sources",
      link: { type: "doc", id: "sources/index" },
      items: [
        "sources/how-it-works",
        "sources/configuration",
        "sources/sampling",
        {
          type: "category",
          label: "Source Augmentation",
          link: { type: "doc", id: "sources/augmentation/index" },
          items: ["sources/augmentation/reference"],
        },
        {
          type: "category",
          label: "Custom Connectors",
          link: { type: "doc", id: "sources/custom-connectors/index" },
          items: ["sources/custom-connectors/reference"],
        },
        "sources/cross-source",
        "sources/content-extraction",
        "sources/file-formats",
        "sources/testing",
        "sources/assets-and-metadata",
        {
          type: "category",
          label: "Lineage & Relationships",
          link: { type: "doc", id: "sources/lineage/index" },
          items: ["sources/lineage/column-level"],
        },
        "sources/lakehouse",
        {
          type: "category",
          label: "Connectors (42)",
          collapsed: true,
          items: sourceItems(false),
        },
        {
          type: "category",
          label: "Code Engines",
          items: sourceItems(true),
        },
      ],
    },
    {
      type: "category",
      label: "Detectors",
      link: { type: "doc", id: "detectors/index" },
      items: [
        "detectors/how-it-works",
        "detectors/findings",
        {
          type: "category",
          label: "Pre-built Detectors",
          link: { type: "doc", id: "detectors/pre-built/index" },
          collapsed: true,
          items: preBuiltDetectorItems,
        },
        {
          type: "category",
          label: "Custom Detectors",
          link: { type: "doc", id: "detectors/custom-detectors/index" },
          collapsed: true,
          items: [
            "detectors/custom-detectors/regex",
            "detectors/custom-detectors/code",
            "detectors/custom-detectors/decision",
            "detectors/custom-detectors/gliner2",
            "detectors/custom-detectors/text-classification",
            "detectors/custom-detectors/image-classification",
            "detectors/custom-detectors/object-detection",
            "detectors/custom-detectors/llm",
            "detectors/custom-detectors/tag",
          ],
        },
      ],
    },
    {
      type: "doc",
      id: "flow",
      label: "Scans",
    },
    {
      type: "category",
      label: "Access & Sign-in",
      link: { type: "doc", id: "access/index" },
      items: [
        "access/getting-started",
        "access/organizing",
        "access/roles",
        "access/operations",
      ],
    },
    {
      type: "category",
      label: "Data Products",
      link: { type: "doc", id: "data-products/index" },
      items: [
        "data-products/creating-and-proposing",
        "data-products/visual-builder-and-ai",
        "data-products/workflow-data-products",
        "data-products/external-data-products",
        "data-products/governance-and-trust",
        "data-products/consuming-and-versioning",
        "data-products/odps-and-contracts",
      ],
    },
    {
      type: "category",
      label: "Semantic Layer",
      link: { type: "doc", id: "semantic-layer/index" },
      items: [
        "semantic-layer/first-metric",
        "semantic-layer/metrics",
        "semantic-layer/ontology",
        "semantic-layer/business-objects",
        "semantic-layer/ai-agents",
        "semantic-layer/apache-ossie",
        "semantic-layer/ossie-files-and-api",
      ],
    },
    {
      type: "doc",
      id: "workflows/index",
      label: "Workflows",
    },
    {
      type: "category",
      label: "SQL & Masking",
      link: { type: "doc", id: "data-query/index" },
      items: ["data-query/mask-for-ai-agents"],
    },
    {
      type: "doc",
      id: "visual-schema",
      label: "Visual Schema",
    },
    {
      type: "category",
      label: "SQL Connections",
      link: { type: "doc", id: "sql-connections/index" },
      items: ["sql-connections/delta-sharing-bridge"],
    },
    {
      type: "doc",
      id: "data-export",
      label: "Data Export",
    },
    {
      type: "doc",
      id: "notifications",
      label: "Notifications",
    },
    {
      type: "category",
      label: "Webhooks",
      link: { type: "doc", id: "webhooks/index" },
      items: [
        "webhooks/chat",
        "webhooks/events",
        "webhooks/verify",
        "webhooks/delivery",
        "webhooks/security",
      ],
    },
    {
      type: "category",
      label: "Automated Agents",
      link: { type: "doc", id: "agents/index" },
      items: ["agents/creating", "agents/permissions-and-safety"],
    },
    {
      type: "category",
      label: "Incidents",
      link: { type: "doc", id: "investigations/index" },
      items: [
        "investigations/automatic",
        "investigations/inquiry",
        {
          type: "category",
          label: "Work an incident",
          link: { type: "doc", id: "investigations/cases/index" },
          collapsed: true,
          items: [
            "investigations/cases/board",
            "investigations/cases/evidence",
            "investigations/cases/leads",
            "investigations/cases/cleanup",
            "investigations/cases/escalation",
            "investigations/cases/links",
            "investigations/cases/hypothesis",
            "investigations/cases/hypothesis-rules",
            "investigations/cases/connections",
            "investigations/cases/organise",
            "investigations/cases/navigate",
            "investigations/cases/use-cases",
            "investigations/cases/timeline",
            "investigations/cases/mcp",
          ],
        },
      ],
    },
    {
      type: "category",
      label: "Duplicates",
      link: { type: "doc", id: "duplicates/index" },
      items: ["duplicates/how-matching-works", "duplicates/settings"],
    },
    {
      type: "category",
      label: "Settings",
      link: { type: "doc", id: "settings/index" },
      items: [
        "settings/instance-settings",
        "settings/embeddings",
        "settings/ai-providers",
        "settings/mcp-server",
        "settings/pause-resume",
        "settings/cleanup",
        "settings/workers",
      ],
    },
  ],
};

export default sidebars;
