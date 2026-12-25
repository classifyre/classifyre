import Link from "@docusaurus/Link";
import useBaseUrl from "@docusaurus/useBaseUrl";

import { Badge } from "@workspace/ui/components/badge";
import { SourceCatalog } from "@workspace/ui/components/source-catalog";
import {
  resolveSourceCatalogMeta,
  type SourceCatalogEntry,
} from "@workspace/ui/lib/source-catalog";
import { isEngineSourceType } from "@workspace/schemas/engine-sources";
import { getAllSourceDocs } from "@workspace/schemas/source-docs";

const conceptLinks = [
  {
    href: "/sources/how-it-works/",
    title: "How Sources Work",
    description:
      "What a source is, the parts of its configuration, and the journey from connecting a system to producing findings.",
  },
  {
    href: "/sources/configuration/",
    title: "Configuration & Fields",
    description:
      "Required (mandatory), masked (secret), and optional fields — how they are validated and how secrets are stored.",
  },
  {
    href: "/sources/sampling/",
    title: "Sampling Strategies",
    description:
      "Latest, Random, and All — how each works, what the controls do, and how to choose.",
  },
  {
    href: "/sources/content-extraction/",
    title: "OCR & Transcription",
    description:
      "Read text inside images and documents, and turn audio and video into text for detectors.",
  },
  {
    href: "/sources/testing/",
    title: "Testing & Scheduling",
    description:
      "Confirm a source connects before scanning, then automate scans on a recurring schedule.",
  },
  {
    href: "/sources/assets-and-metadata/",
    title: "Assets & Metadata",
    description:
      "What a scan produces — assets, their kinds and change status, the metadata attached to each, and how it feeds detectors.",
  },
  {
    href: "/sources/lineage/",
    title: "Lineage & Relationships",
    description:
      "Where data came from and what breaks if it changes — the relationship classes, column-level lineage, and which sources report it.",
  },
];

export function SourcesOverview() {
  const sources = getAllSourceDocs();
  const baseUrl = useBaseUrl("/");
  const normalizedBase = baseUrl.endsWith("/") ? baseUrl.slice(0, -1) : baseUrl;

  // A source that runs code is in the catalog, but is not a connector.
  const connectors = sources.filter(
    (source) => !isEngineSourceType(source.sourceType),
  );
  const totalExamples = connectors.reduce(
    (sum, source) => sum + source.examples.length,
    0,
  );

  const catalogEntries: SourceCatalogEntry[] = sources
    .map((source) => {
      const catalogMeta = resolveSourceCatalogMeta(source.sourceType, {
        label: source.label,
      });

      return {
        type: source.sourceType,
        href: `${normalizedBase}/sources/${source.slug}/`,
        ...catalogMeta,
      };
    })
    .sort((left, right) => left.label.localeCompare(right.label));

  return (
    <div className="space-y-8">
      <header id="sources-overview" className="scroll-mt-24 space-y-4">
        <div className="flex flex-wrap gap-2 text-xs">
          <Badge variant="outline">{connectors.length} source types</Badge>
          <Badge variant="outline">{totalExamples} examples</Badge>
        </div>
        <p className="max-w-3xl leading-7 text-muted-foreground">
          A <strong className="text-foreground">source</strong> is a connection
          to a system you already run — a database, a data lake, a collaboration
          tool, a content platform. Classifyre scans it, turns its contents into{" "}
          <strong className="text-foreground">assets</strong>, runs{" "}
          <Link
            to="/detectors/"
            className="font-semibold text-foreground underline decoration-accent decoration-2 underline-offset-2"
          >
            detectors
          </Link>{" "}
          over them, and records any{" "}
          <strong className="text-foreground">findings</strong>. Each source
          type below has its own reference page — what it extracts, what it
          needs to connect, and every setting — and the concept guides explain
          the ideas they all share.
        </p>
      </header>

      <section id="sources-concepts" className="scroll-mt-24 space-y-4">
        <h2 className="border-b-2 border-border pb-2 font-serif text-2xl font-black uppercase tracking-[0.06em] text-foreground sm:text-3xl">
          Learn the concepts
        </h2>
        <div className="grid gap-4 sm:grid-cols-2">
          {conceptLinks.map((concept) => (
            <Link
              key={concept.href}
              to={concept.href}
              className="group flex flex-col gap-2 rounded-[6px] border-2 border-border bg-background p-4 !no-underline transition-colors hover:border-foreground"
            >
              <span className="font-serif text-lg font-black uppercase leading-tight tracking-[0.04em] text-foreground">
                {concept.title}
              </span>
              <span className="text-sm leading-6 text-muted-foreground">
                {concept.description}
              </span>
            </Link>
          ))}
        </div>
      </section>

      <section id="sources-catalog" className="scroll-mt-24 space-y-4">
        <h2 className="border-b-2 border-border pb-2 font-serif text-2xl font-black uppercase tracking-[0.06em] text-foreground sm:text-3xl">
          Source Catalog
        </h2>
        <SourceCatalog entries={catalogEntries} />
      </section>
    </div>
  );
}
