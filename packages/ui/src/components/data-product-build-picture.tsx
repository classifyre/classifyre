"use client";

import * as React from "react";
import {
  BarChart3,
  EyeOff,
  NotebookPen,
  Rows3,
  ScrollText,
  ShieldCheck,
  SquareTerminal,
  Table2,
  Workflow,
} from "lucide-react";
import {
  siApacheairflow,
  siApachespark,
  siDatabricks,
  siDbeaver,
  siModelcontextprotocol,
  siPostgresql,
} from "simple-icons";
import { cn } from "@workspace/ui/lib/utils";
import {
  FlowCanvas,
  FlowReel,
  type FlowWire,
} from "@workspace/ui/components/flow-diagram";
import { Skeleton } from "@workspace/ui/components/skeleton";
import { getSourceTypeIcon } from "@workspace/ui/components/source-icon";

/*
 * The ways a Data Product is built, as pictures: the same guard and the same
 * readers at the end, and what comes before it is the difference. Live query
 * joins many sources on every read; a workflow turns them into a table that
 * is checked and kept; a table built elsewhere is filled by a pipeline
 * outside Classifyre and only read through it. Used by the app's
 * "How is it built?" question, the website and the documentation, each with
 * its own words.
 */

type IconLike = React.ComponentType<{ className?: string }>;

function brand(icon: { path: string }): IconLike {
  function BrandIcon({ className }: { className?: string }) {
    return (
      <svg
        viewBox="0 0 24 24"
        fill="currentColor"
        className={className}
        aria-hidden
      >
        <path d={icon.path} />
      </svg>
    );
  }
  return BrandIcon;
}

export interface BuildPictureSource {
  name: string;
  /** A source type, for its icon (`POSTGRESQL`, `SNOWFLAKE`, …). */
  type: string;
  /** ok: its last scan worked; failed: it did not; example: not a real source. */
  state: "ok" | "failed" | "example";
}

/** Kinds of source Classifyre reads, for when there are no real ones to show. */
export function exampleBuildSources(
  state: BuildPictureSource["state"] = "example",
): BuildPictureSource[] {
  return [
    { name: "PostgreSQL", type: "POSTGRESQL" },
    { name: "Snowflake", type: "SNOWFLAKE" },
    { name: "Databricks", type: "DATABRICKS" },
    { name: "Iceberg", type: "ICEBERG_REST" },
    { name: "S3 · Azure · GCS", type: "S3_COMPATIBLE_STORAGE" },
    { name: "Salesforce", type: "SALESFORCE" },
    { name: "MySQL", type: "MYSQL" },
    { name: "BigQuery", type: "BIGQUERY" },
  ].map((source) => ({ ...source, state }));
}

/** Every word in the pictures; the product names stay as they are. */
export interface BuildPictureLabels {
  /** Above the sources: "Your sources", or "Sources you scan". */
  sources: string;
  liveCore: string;
  liveCoreSub: string;
  guardCore: string;
  guardCoreSub: string;
  guardMasks: string;
  guardRows: string;
  guardLog: string;
  readers: string;
  readerWorkbench: string;
  readerAgents: string;
  pipeline: string;
  pipelineTable: string;
  /** What the live picture shows, for screen readers. */
  liveDescription: string;
  /** What the external picture shows, for screen readers. */
  externalDescription: string;
}

/** The words of the workflow picture. */
export interface WorkflowPictureLabels {
  title: string;
  /** What happens in a run, in order: read, compute, check. */
  steps: readonly [string, string, string];
  table: string;
  /** What the picture shows, for screen readers. */
  description: string;
}

const SparkIcon = brand(siApachespark);

const PIPELINE_TOOLS: ReadonlyArray<{ name: string; icon: IconLike }> = [
  { name: "dbt", icon: Workflow },
  { name: "Databricks", icon: brand(siDatabricks) },
  { name: "Spark", icon: brand(siApachespark) },
  { name: "Airflow", icon: brand(siApacheairflow) },
  { name: "Dagster", icon: Workflow },
  { name: "Fivetran", icon: Workflow },
];

const READERS: ReadonlyArray<{
  key: string;
  icon: IconLike;
  label?: string;
}> = [
  { key: "workbench", icon: SquareTerminal },
  { key: "dbeaver", icon: brand(siDbeaver), label: "DBeaver" },
  { key: "psql", icon: brand(siPostgresql), label: "psql · JDBC · ODBC" },
  { key: "powerbi", icon: BarChart3, label: "Power BI · Excel" },
  { key: "tableau", icon: getSourceTypeIcon("TABLEAU"), label: "Tableau" },
  { key: "agents", icon: brand(siModelcontextprotocol) },
];

const PICTURE_GRID =
  "grid w-full max-w-[760px] grid-cols-[minmax(0,1.2fr)_minmax(0,1.1fr)_minmax(0,1fr)] items-center gap-x-12";

function ColumnLabel({ children }: { children: React.ReactNode }) {
  return (
    <p className="mb-1.5 text-[10px] leading-tight font-medium uppercase tracking-[0.12em] text-muted-foreground">
      {children}
    </p>
  );
}

function SourceRow({ source }: { source: BuildPictureSource }) {
  const Icon = getSourceTypeIcon(source.type);
  return (
    <span className="flex w-full min-w-0 items-center gap-2 text-xs">
      <Icon className="size-3.5 shrink-0 text-muted-foreground" />
      <span className="min-w-0 truncate">{source.name}</span>
      <span
        aria-hidden
        className={cn(
          "ml-auto size-1.5 shrink-0 rounded-full",
          source.state === "ok" && "bg-accent-ink dark:bg-accent",
          source.state === "failed" && "bg-destructive",
          source.state === "example" && "bg-foreground/20",
        )}
      />
    </span>
  );
}

/** The sources, drifting by; null shows them loading. */
function Sources({
  label,
  sources,
}: {
  label: string;
  sources: readonly BuildPictureSource[] | null;
}) {
  return (
    <div>
      <ColumnLabel>{label}</ColumnLabel>
      <div
        data-flow-node="sources"
        className="rounded-[4px] border-2 border-border bg-card px-2"
      >
        {sources === null ? (
          <div className="space-y-2 py-2">
            {[0, 1, 2, 3].map((row) => (
              <Skeleton key={row} className="h-4 w-full" />
            ))}
          </div>
        ) : (
          <FlowReel
            items={sources}
            rows={5}
            rowHeight={28}
            getKey={(source) => `${source.type}-${source.name}`}
            renderItem={(source) => <SourceRow source={source} />}
          />
        )}
      </div>
    </div>
  );
}

/** The dark block in the middle: what runs the read, and what guards it. */
function Core({
  title,
  subtitle,
  labels,
}: {
  title: string;
  subtitle: string;
  labels: BuildPictureLabels;
}) {
  const guards: Array<[IconLike, string, boolean]> = [
    [EyeOff, labels.guardMasks, true],
    [Rows3, labels.guardRows, false],
    [ScrollText, labels.guardLog, false],
  ];
  return (
    <div
      data-flow-node="core"
      className="overflow-hidden rounded-[6px] border-2 border-[#0a0a0a] bg-[#0a0a0a] text-white dark:border-accent/60"
    >
      <div aria-hidden className="h-1 bg-accent" />
      <div className="space-y-2.5 p-3">
        <div>
          <p className="font-mono text-[11px] font-bold uppercase tracking-[0.14em] text-accent">
            {title}
          </p>
          <p className="mt-0.5 text-[11px] leading-snug text-white/65">
            {subtitle}
          </p>
        </div>
        <ul className="space-y-1">
          {guards.map(([GuardIcon, label, redacted]) => (
            <li
              key={label}
              className="flex items-center gap-2 rounded-[3px] border border-white/12 bg-white/[0.04] px-2 py-1 text-[11px]"
            >
              <GuardIcon className="size-3 shrink-0 text-accent" />
              <span className="min-w-0 leading-tight">{label}</span>
              {redacted ? (
                <span
                  aria-hidden
                  className="ml-auto h-2 w-5 shrink-0 rounded-[1px] bg-destructive"
                />
              ) : null}
            </li>
          ))}
        </ul>
      </div>
    </div>
  );
}

function Readers({ labels }: { labels: BuildPictureLabels }) {
  return (
    <div>
      <ColumnLabel>{labels.readers}</ColumnLabel>
      <ul className="space-y-1">
        {READERS.map(({ key, icon: Icon, label }, index) => (
          <li
            key={key}
            data-flow-node={`reader-${index}`}
            className="flex h-6 items-center gap-2 rounded-[4px] border border-border/40 bg-card px-2 text-xs"
          >
            <Icon className="size-3.5 shrink-0 text-muted-foreground" />
            <span className="min-w-0 truncate">
              {label ??
                (key === "workbench"
                  ? labels.readerWorkbench
                  : labels.readerAgents)}
            </span>
          </li>
        ))}
      </ul>
    </div>
  );
}

const READER_WIRES: FlowWire[] = READERS.map((_, index) => ({
  from: "core",
  fromAt: 0.3 + (0.4 * index) / (READERS.length - 1),
  to: `reader-${index}`,
}));

const LIVE_WIRES: FlowWire[] = [
  { from: "sources", fromAt: 0.3, to: "core", toAt: 0.38 },
  { from: "sources", fromAt: 0.5, to: "core", toAt: 0.5 },
  { from: "sources", fromAt: 0.7, to: "core", toAt: 0.62 },
  ...READER_WIRES,
];

const EXTERNAL_WIRES: FlowWire[] = [
  { from: "pipeline", to: "table", axis: "y" },
  { from: "table", to: "core" },
  ...READER_WIRES,
];

const WORKFLOW_WIRES: FlowWire[] = [
  { from: "sources", fromAt: 0.35, to: "workflow", toAt: 0.35 },
  { from: "sources", fromAt: 0.5, to: "workflow", toAt: 0.5 },
  { from: "sources", fromAt: 0.65, to: "workflow", toAt: 0.65 },
  { from: "workflow", to: "core", axis: "y" },
  ...READER_WIRES,
];

interface PictureProps {
  labels: BuildPictureLabels;
  className?: string;
  "data-testid"?: string;
}

/**
 * Live query: sources drifting by on the left, wired into the SQL that runs
 * on every read, then out to the readers. `sources` null shows them loading.
 */
export function LiveBuildPicture({
  labels,
  sources,
  className,
  "data-testid": testId,
}: PictureProps & { sources: readonly BuildPictureSource[] | null }) {
  return (
    <FlowCanvas
      wires={LIVE_WIRES}
      className={cn(PICTURE_GRID, className)}
      role="img"
      aria-label={labels.liveDescription}
      data-testid={testId}
    >
      <Sources label={labels.sources} sources={sources} />
      <Core
        title={labels.liveCore}
        subtitle={labels.liveCoreSub}
        labels={labels}
      />
      <Readers labels={labels} />
    </FlowCanvas>
  );
}

/**
 * Built elsewhere: a pipeline outside Classifyre fills one table, and
 * Classifyre guards every read of it on the way to the same readers.
 */
export function ExternalBuildPicture({
  labels,
  className,
  "data-testid": testId,
}: PictureProps) {
  return (
    <FlowCanvas
      wires={EXTERNAL_WIRES}
      className={cn(PICTURE_GRID, className)}
      role="img"
      aria-label={labels.externalDescription}
      data-testid={testId}
    >
      <div>
        <ColumnLabel>{labels.pipeline}</ColumnLabel>
        <div className="space-y-5 rounded-[4px] border-2 border-dashed border-foreground/35 p-2">
          <div data-flow-node="pipeline">
            <FlowReel
              items={PIPELINE_TOOLS}
              rows={3}
              rowHeight={26}
              getKey={(tool) => tool.name}
              renderItem={({ name, icon: Icon }) => (
                <span className="flex min-w-0 items-center gap-2 text-xs">
                  <Icon className="size-3.5 shrink-0 text-muted-foreground" />
                  <span className="truncate">{name}</span>
                </span>
              )}
            />
          </div>
          <div
            data-flow-node="table"
            className="flex items-center gap-1.5 rounded-[3px] border-2 border-foreground bg-card px-2 py-1.5"
          >
            <Table2 className="size-3.5 shrink-0" aria-hidden />
            <span className="min-w-0 text-[11px] leading-tight">
              {labels.pipelineTable}
            </span>
          </div>
        </div>
      </div>
      <Core
        title={labels.guardCore}
        subtitle={labels.guardCoreSub}
        labels={labels}
      />
      <Readers labels={labels} />
    </FlowCanvas>
  );
}

/**
 * A workflow: it reads the sources masked, runs somebody's Python (on their
 * Spark, with `spark`), and its table is checked before anyone reads it. The
 * steps light up one after another. `sources` null shows them loading.
 */
export function WorkflowBuildPicture({
  labels,
  workflow,
  sources,
  spark = false,
  className,
  "data-testid": testId,
}: PictureProps & {
  workflow: WorkflowPictureLabels;
  sources: readonly BuildPictureSource[] | null;
  spark?: boolean;
}) {
  const steps: Array<[IconLike, string]> = [
    [EyeOff, workflow.steps[0]],
    [spark ? SparkIcon : SquareTerminal, workflow.steps[1]],
    [ShieldCheck, workflow.steps[2]],
  ];
  return (
    <FlowCanvas
      wires={WORKFLOW_WIRES}
      className={cn(PICTURE_GRID, className)}
      role="img"
      aria-label={workflow.description}
      data-testid={testId}
    >
      <Sources label={labels.sources} sources={sources} />
      <div className="space-y-6">
        <div
          data-flow-node="workflow"
          className="rounded-[6px] border-2 border-foreground bg-card p-2"
        >
          <p className="flex items-center gap-1.5 px-1 pb-2 text-[11px] font-semibold">
            <NotebookPen className="size-3.5 shrink-0" aria-hidden />
            <span className="min-w-0 leading-tight">{workflow.title}</span>
          </p>
          <ol className="space-y-1">
            {steps.map(([StepIcon, label], index) => (
              <li
                key={label}
                className="flow-step flex items-center gap-2 rounded-[3px] border border-border/40 px-2 py-1 text-[11px]"
                style={
                  { "--flow-delay": `${index * 2}s` } as React.CSSProperties
                }
              >
                <StepIcon className="size-3 shrink-0" />
                <span className="min-w-0 leading-tight">{label}</span>
                {spark && index === 1 ? (
                  <span aria-hidden className="ml-auto flex shrink-0 gap-0.5">
                    {[0, 1, 2].map((worker) => (
                      <span
                        key={worker}
                        className="size-2 rounded-[1px] border border-foreground/60"
                      />
                    ))}
                  </span>
                ) : null}
              </li>
            ))}
          </ol>
          <div className="mt-2 flex items-center gap-1.5 rounded-[3px] border-2 border-foreground px-2 py-1.5">
            <Table2 className="size-3.5 shrink-0" aria-hidden />
            <span className="min-w-0 text-[11px] leading-tight">
              {workflow.table}
            </span>
          </div>
        </div>
        <Core
          title={labels.guardCore}
          subtitle={labels.guardCoreSub}
          labels={labels}
        />
      </div>
      <Readers labels={labels} />
    </FlowCanvas>
  );
}
