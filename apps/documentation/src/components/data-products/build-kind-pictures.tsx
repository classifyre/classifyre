import * as React from "react";

import {
  ExternalBuildPicture,
  LiveBuildPicture,
  exampleBuildSources,
  type BuildPictureLabels,
} from "@workspace/ui/components/data-product-build-picture";

/*
 * The two build kinds as the app draws them on "How is it built?": the same
 * guard and the same readers, and a different start. Shown on the Data
 * Products overview.
 */

const LABELS: BuildPictureLabels = {
  sources: "Your scanned sources",
  liveCore: "Live SQL",
  liveCoreSub: "Joins your tables on every read",
  guardCore: "Classifyre",
  guardCoreSub: "Guards every read of the table",
  guardMasks: "Masks stay on",
  guardRows: "Row rules",
  guardLog: "Every read logged",
  readers: "Who reads it",
  readerWorkbench: "SQL workbench",
  readerAgents: "AI agents (MCP)",
  pipeline: "Your pipeline",
  pipelineTable: "The table it builds",
  liveDescription:
    "In Classifyre: your scanned sources are joined by live SQL on every read. Masks, row rules and the read log apply before anything reaches the SQL workbench, DBeaver, psql, Power BI, Excel, Tableau or AI agents.",
  externalDescription:
    "Elsewhere: your pipeline, such as dbt, Databricks, Spark or Airflow, builds one table on its own schedule. Classifyre guards every read of that table with the same masks, row rules and read log, for the same readers.",
};

const SOURCES = exampleBuildSources("ok");

function Panel({
  title,
  caption,
  children,
}: {
  title: string;
  caption: string;
  children: React.ReactNode;
}) {
  return (
    <figure className="m-0 overflow-hidden rounded-[6px] border-2 border-border bg-card">
      <div className="hidden justify-center border-b-2 border-border bg-muted/40 px-6 py-7 sm:flex">
        {children}
      </div>
      <figcaption className="px-5 py-3 text-sm">
        <strong>{title}</strong>
        <span className="text-muted-foreground"> · {caption}</span>
      </figcaption>
    </figure>
  );
}

export function BuildKindPictures() {
  return (
    <div className="not-prose my-6 grid gap-4">
      <Panel
        title="In Classifyre"
        caption="Live SQL joins your scanned sources each time someone reads the product."
      >
        <LiveBuildPicture labels={LABELS} sources={SOURCES} />
      </Panel>
      <Panel
        title="Elsewhere"
        caption="Your pipeline builds the table; Classifyre guards every read of it."
      >
        <ExternalBuildPicture labels={LABELS} />
      </Panel>
    </div>
  );
}
