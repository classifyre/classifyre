"use client";

import * as React from "react";
import Link from "next/link";
import {
  ArrowRight,
  Code2,
  NotebookPen,
  Workflow,
  Zap,
  type LucideIcon,
} from "lucide-react";
import { api, type SourceListItem } from "@workspace/api-client";
import { Button, RadioGroup, RadioGroupItem } from "@workspace/ui/components";
import {
  ExternalBuildPicture,
  LiveBuildPicture,
  WorkflowBuildPicture,
  exampleBuildSources,
  type BuildPictureLabels,
  type BuildPictureSource,
} from "@workspace/ui/components/data-product-build-picture";
import { cn } from "@workspace/ui/lib/utils";
import { Can } from "@/hooks/use-me";
import { tileActiveClass, tileIdleClass } from "@/components/panel-card";
import { useNsPath } from "@/lib/ns-path";
import { useTranslation } from "@/hooks/use-translation";

/** What the API knows; every port of a product is built the same way. */
export type BuildKind = "live_sql" | "workflow" | "external";

/**
 * What is asked: Spark is a workflow as well, one that runs somewhere else.
 * Kept in the address (`?kind=`).
 */
export const BUILD_CHOICES = [
  "live_sql",
  "workflow",
  "workflow_spark",
  "external",
] as const;
export type BuildChoice = (typeof BUILD_CHOICES)[number];

export const isBuildChoice = (value: unknown): value is BuildChoice =>
  BUILD_CHOICES.includes(value as BuildChoice);

export const buildKindOf = (choice: BuildChoice): BuildKind =>
  choice === "workflow_spark" ? "workflow" : choice;

const ICONS: Record<BuildChoice, LucideIcon> = {
  live_sql: Code2,
  workflow: NotebookPen,
  workflow_spark: Zap,
  external: Workflow,
};

/** The scanned sources of this workspace, or null while they load. */
function useScannedSources(): BuildPictureSource[] | null {
  const [sources, setSources] = React.useState<BuildPictureSource[] | null>(
    null,
  );
  React.useEffect(() => {
    let active = true;
    api.sources
      .sourcesControllerListSources()
      .then((list) => {
        if (!active) return;
        const scanned = ((list ?? []) as unknown as SourceListItem[])
          .filter(
            (source) =>
              source.lastRunAt &&
              !["DATA_PRODUCT", "WORKFLOW"].includes(source.type.toUpperCase()),
          )
          .map<BuildPictureSource>((source) => ({
            name: source.name,
            type: source.type,
            state: /fail|error/i.test(source.lastRunStatus ?? "")
              ? "failed"
              : "ok",
          }));
        setSources(scanned);
      })
      .catch(() => {
        if (active) setSources([]);
      });
    return () => {
      active = false;
    };
  }, []);
  return sources;
}

function useBuildPictureLabels(yours: boolean): BuildPictureLabels {
  const { t } = useTranslation();
  return {
    sources: yours
      ? t("dataProducts.chooser.sourcesYours")
      : t("dataProducts.chooser.sourcesExamples"),
    liveCore: t("dataProducts.chooser.liveCore"),
    liveCoreSub: t("dataProducts.chooser.liveCoreSub"),
    guardCore: t("dataProducts.chooser.guardCore"),
    guardCoreSub: t("dataProducts.chooser.guardCoreSub"),
    guardMasks: t("dataProducts.chooser.guardMasks"),
    guardRows: t("dataProducts.chooser.guardRows"),
    guardLog: t("dataProducts.chooser.guardLog"),
    readers: t("dataProducts.chooser.readers"),
    readerWorkbench: t("dataProducts.chooser.readerWorkbench"),
    readerAgents: t("dataProducts.chooser.readerAgents"),
    pipeline: t("dataProducts.chooser.pipeline"),
    pipelineTable: t("dataProducts.chooser.pipelineTable"),
    liveDescription: t("dataProducts.chooser.liveFlowLabel"),
    externalDescription: t("dataProducts.chooser.externalFlowLabel"),
  };
}

/**
 * The first question of a new Data Product: where its data is built. The
 * ways stand on the left; the picture on the right shows how data reaches a
 * reader in the one that is picked, since that is the whole difference. What
 * guards the read is the same in all of them.
 */
export function BuildKindChooser({
  sparkSources,
  maySeeWorkflows,
  mayBuildWorkflows,
  onChoose,
}: {
  /** The Spark sources this person may use; null while they load. */
  sparkSources: number | null;
  maySeeWorkflows: boolean;
  mayBuildWorkflows: boolean;
  onChoose: (choice: BuildChoice) => void;
}) {
  const { t } = useTranslation();
  const href = useNsPath();
  const [picked, setPicked] = React.useState<BuildChoice>("live_sql");
  const scanned = useScannedSources();
  const labels = useBuildPictureLabels(scanned !== null && scanned.length > 0);
  const sources =
    scanned === null
      ? null
      : scanned.length > 0
        ? scanned
        : exampleBuildSources();

  const spark = picked === "workflow_spark";
  const text = (
    key: "title" | "summary" | "fresh" | "youDo" | "bestFor" | "cta",
    choice = picked,
  ) => t(`dataProducts.chooser.${choice}.${key}`);
  // Why it cannot be chosen now, with what helps.
  const blocked =
    // Somebody else's workflow can be used without the right to build one.
    (picked === "workflow" && !maySeeWorkflows) || (spark && !mayBuildWorkflows)
      ? t("dataProducts.chooser.noWorkflowRight")
      : spark && sparkSources === 0
        ? t("dataProducts.chooser.noSpark")
        : null;

  return (
    <section
      aria-labelledby="dp-kind-heading"
      className="space-y-5"
      data-testid="dp-kind-chooser"
    >
      <div className="max-w-2xl space-y-1">
        <h2
          id="dp-kind-heading"
          className="font-serif text-lg font-black uppercase tracking-[0.06em]"
        >
          {t("dataProducts.external.howBuilt")}
        </h2>
        <p className="text-sm text-muted-foreground">
          {t("dataProducts.chooser.intro")}
        </p>
      </div>
      <div className="grid items-start gap-5 lg:grid-cols-[minmax(0,20rem)_minmax(0,1fr)]">
        <RadioGroup
          value={picked}
          onValueChange={(value) => setPicked(value as BuildChoice)}
          aria-labelledby="dp-kind-heading"
          className="grid gap-2.5 sm:grid-cols-2 lg:grid-cols-1"
        >
          {BUILD_CHOICES.map((choice) => {
            const Icon = ICONS[choice];
            return (
              <label
                key={choice}
                className={cn(
                  "flex cursor-pointer items-start gap-3 rounded-[4px] border-2 px-3.5 py-3 has-[:focus-visible]:ring-2 has-[:focus-visible]:ring-ring",
                  picked === choice ? tileActiveClass : tileIdleClass,
                )}
                data-testid={`dp-kind-${choice}`}
              >
                <RadioGroupItem value={choice} className="sr-only" />
                <Icon className="mt-0.5 size-4 shrink-0" aria-hidden />
                <span className="min-w-0 space-y-0.5">
                  <span className="block text-sm font-semibold">
                    {text("title", choice)}
                  </span>
                  <span className="block text-xs opacity-75">
                    {text("summary", choice)}
                  </span>
                </span>
              </label>
            );
          })}
        </RadioGroup>

        <div className="overflow-hidden rounded-[4px] border-2 border-border bg-card">
          {/* As tall as the tallest picture: nothing jumps on a change. */}
          <div className="hidden min-h-[27rem] items-center justify-center border-b-2 border-border bg-muted/40 px-8 py-7 sm:flex">
            {picked === "live_sql" ? (
              <LiveBuildPicture
                labels={labels}
                sources={sources}
                data-testid="dp-kind-picture"
              />
            ) : picked === "external" ? (
              <ExternalBuildPicture
                labels={labels}
                data-testid="dp-kind-picture"
              />
            ) : (
              <WorkflowBuildPicture
                key={picked}
                labels={labels}
                spark={spark}
                workflow={{
                  title: t("dataProducts.chooser.flow.title"),
                  steps: [
                    t("dataProducts.chooser.flow.read"),
                    t(
                      spark
                        ? "dataProducts.chooser.flow.runSpark"
                        : "dataProducts.chooser.flow.run",
                    ),
                    t("dataProducts.chooser.flow.check"),
                  ],
                  table: t("dataProducts.chooser.flow.table"),
                  description: t(
                    spark
                      ? "dataProducts.chooser.flow.sparkLabel"
                      : "dataProducts.chooser.flow.label",
                  ),
                }}
                sources={sources}
                data-testid="dp-kind-picture"
              />
            )}
          </div>
          <div className="space-y-5 px-5 py-5" aria-live="polite">
            <dl className="grid gap-4 text-sm sm:grid-cols-3">
              {(["fresh", "youDo", "bestFor"] as const).map((fact) => (
                <div key={fact} className="space-y-0.5">
                  <dt className="text-xs font-medium text-muted-foreground">
                    {t(`dataProducts.chooser.${fact}`)}
                  </dt>
                  <dd className="leading-snug">{text(fact)}</dd>
                </div>
              ))}
            </dl>
            <div className="flex flex-wrap items-center gap-3">
              <Button
                className="rounded-[4px]"
                disabled={blocked !== null || (spark && sparkSources === null)}
                onClick={() => onChoose(picked)}
                data-testid="dp-kind-continue"
              >
                {text("cta")}
                <ArrowRight className="ml-1.5 size-4" aria-hidden />
              </Button>
              {blocked && (
                <p className="text-sm text-muted-foreground" role="status">
                  {blocked}{" "}
                  {spark && mayBuildWorkflows && (
                    <Can capability="source.manage">
                      <Link
                        href={href("/sources/new")}
                        className="underline underline-offset-2"
                      >
                        {t("dataProducts.chooser.addSpark")}
                      </Link>
                    </Can>
                  )}
                </p>
              )}
            </div>
          </div>
        </div>
      </div>
    </section>
  );
}
