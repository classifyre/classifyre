import * as React from "react";

import {
  ExternalBuildPicture,
  LiveBuildPicture,
  WorkflowBuildPicture,
  exampleBuildSources,
  type BuildPictureLabels,
  type WorkflowPictureLabels,
} from "@workspace/ui/components/data-product-build-picture";

/*
 * The build kinds as the app draws them on "How is it built?": the same
 * guard and the same readers, and a different start. Shown on the Data
 * Products overview.
 */

const LABELS: BuildPictureLabels = {
  sources: "Your scanned sources",
  liveCore: "Live query",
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
    "Live query: your scanned sources are joined by SQL on every read. Masks, row rules and the read log apply before anything reaches the SQL workbench, DBeaver, psql, Power BI, Excel, Tableau or AI agents.",
  externalDescription:
    "Built elsewhere: your pipeline, such as dbt, Databricks, Spark or Airflow, builds one table on its own schedule. Classifyre guards every read of that table with the same masks, row rules and read log, for the same readers.",
};

const WORKFLOW: WorkflowPictureLabels = {
  title: "Your workflow",
  steps: [
    "Reads, always masked",
    "Runs your Python, here or on Spark",
    "Checked for personal data",
  ],
  table: "The table it builds",
  description:
    "Workflow: it reads your sources with masks on, runs your Python on Classifyre or on your own Spark, and builds a table. The table is checked for personal data before anyone can open it. Classifyre guards every read of it, for the same readers.",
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
        title="Live query"
        caption="A live query joins your scanned sources each time someone reads the product."
      >
        <LiveBuildPicture labels={LABELS} sources={SOURCES} />
      </Panel>
      <Panel
        title="Workflow"
        caption="Your Python builds the table, on a schedule or when you run it."
      >
        <WorkflowBuildPicture
          labels={LABELS}
          workflow={WORKFLOW}
          sources={SOURCES}
        />
      </Panel>
      <Panel
        title="Built elsewhere"
        caption="Your pipeline builds the table; Classifyre guards every read of it."
      >
        <ExternalBuildPicture labels={LABELS} />
      </Panel>
    </div>
  );
}
