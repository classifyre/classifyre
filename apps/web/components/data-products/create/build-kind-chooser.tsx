"use client";

import * as React from "react";
import { ArrowRight, Code2, Workflow, type LucideIcon } from "lucide-react";
import { api, type SourceListItem } from "@workspace/api-client";
import { Button } from "@workspace/ui/components";
import {
  ExternalBuildPicture,
  LiveBuildPicture,
  exampleBuildSources,
  type BuildPictureLabels,
  type BuildPictureSource,
} from "@workspace/ui/components/data-product-build-picture";
import { cn } from "@workspace/ui/lib/utils";
import { useTranslation } from "@/hooks/use-translation";

/** `live_sql`: Classifyre runs the SQL. `external`: a table built elsewhere. */
export type BuildKind = "live_sql" | "external";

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
              source.lastRunAt && source.type.toUpperCase() !== "DATA_PRODUCT",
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
 * The first question of a new Data Product: where its data is built. Two
 * cards, each with a picture of the way data reaches a reader, since that is
 * the whole difference: live SQL joins the sources on every read; a table
 * built elsewhere is filled by its pipeline and only read through
 * Classifyre. What guards the read is the same in both.
 */
export function BuildKindChooser({
  onChoose,
}: {
  onChoose: (kind: BuildKind) => void;
}) {
  const { t } = useTranslation();
  const scanned = useScannedSources();
  const labels = useBuildPictureLabels(scanned !== null && scanned.length > 0);
  return (
    <section
      aria-labelledby="dp-kind-heading"
      className="space-y-5"
      data-testid="dp-kind-chooser"
    >
      <div className="mx-auto max-w-2xl space-y-1 text-center">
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
      <div className="grid gap-5">
        <KindCard
          kind="live_sql"
          icon={Code2}
          title={t("dataProducts.external.kindLive")}
          summary={t("dataProducts.external.kindLiveHint")}
          picture={
            <LiveBuildPicture
              labels={labels}
              sources={
                scanned === null
                  ? null
                  : scanned.length > 0
                    ? scanned
                    : exampleBuildSources()
              }
              data-testid="dp-kind-live-picture"
            />
          }
          facts={[
            [
              t("dataProducts.chooser.fresh"),
              t("dataProducts.chooser.liveFresh"),
            ],
            [
              t("dataProducts.chooser.youDo"),
              t("dataProducts.chooser.liveYouDo"),
            ],
            [
              t("dataProducts.chooser.bestFor"),
              t("dataProducts.chooser.liveBestFor"),
            ],
          ]}
          cta={t("dataProducts.chooser.liveCta")}
          onChoose={onChoose}
          testId="dp-kind-live"
        />
        <KindCard
          kind="external"
          icon={Workflow}
          title={t("dataProducts.external.kindExternal")}
          summary={t("dataProducts.external.kindExternalHint")}
          picture={
            <ExternalBuildPicture
              labels={labels}
              data-testid="dp-kind-external-picture"
            />
          }
          facts={[
            [
              t("dataProducts.chooser.fresh"),
              t("dataProducts.chooser.externalFresh"),
            ],
            [
              t("dataProducts.chooser.youDo"),
              t("dataProducts.chooser.externalYouDo"),
            ],
            [
              t("dataProducts.chooser.bestFor"),
              t("dataProducts.chooser.externalBestFor"),
            ],
          ]}
          cta={t("dataProducts.chooser.externalCta")}
          onChoose={onChoose}
          testId="dp-kind-external"
        />
      </div>
    </section>
  );
}

function KindCard({
  kind,
  icon: Icon,
  title,
  summary,
  picture,
  facts,
  cta,
  onChoose,
  testId,
}: {
  kind: BuildKind;
  icon: LucideIcon;
  title: string;
  summary: string;
  picture: React.ReactNode;
  facts: Array<[string, string]>;
  cta: string;
  onChoose: (kind: BuildKind) => void;
  testId: string;
}) {
  return (
    <div
      className={cn(
        "grid overflow-hidden rounded-[6px] border-2 border-border bg-card transition-colors xl:grid-cols-[minmax(0,1.6fr)_minmax(0,1fr)]",
        "focus-within:border-foreground hover:border-foreground",
      )}
      data-kind={kind}
    >
      <div className="hidden items-center justify-center border-b-2 border-border bg-muted/40 px-8 py-8 sm:flex xl:border-b-0 xl:border-r-2">
        {picture}
      </div>
      <div className="flex flex-col items-center justify-center gap-5 px-8 py-7 text-center">
        <div className="flex max-w-sm flex-col items-center gap-2">
          <span
            className="flex size-10 items-center justify-center rounded-[6px] bg-foreground text-background [&_svg]:size-5"
            aria-hidden
          >
            <Icon />
          </span>
          <h3 className="text-lg font-semibold">{title}</h3>
          <p className="text-sm text-muted-foreground">{summary}</p>
        </div>
        <dl className="grid w-full max-w-sm gap-3 border-t border-border/20 pt-4 text-sm">
          {facts.map(([term, detail]) => (
            <div key={term} className="space-y-0.5">
              <dt className="text-xs font-medium text-muted-foreground">
                {term}
              </dt>
              <dd className="leading-snug">{detail}</dd>
            </div>
          ))}
        </dl>
        <Button
          className="rounded-[4px]"
          onClick={() => onChoose(kind)}
          data-testid={testId}
        >
          {cta}
          <ArrowRight className="ml-1.5 size-4" aria-hidden />
        </Button>
      </div>
    </div>
  );
}
