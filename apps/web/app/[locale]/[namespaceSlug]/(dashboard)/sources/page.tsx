"use client";

import { nsPath } from "@/lib/ns-path";
import { useCallback, useEffect, useRef, useState } from "react";
import { useRouter } from "next/navigation";
import { Database, Plus, ScanSearch } from "lucide-react";
import { Tabs, TabsContent, TabsList } from "@workspace/ui/components";
import { Button } from "@workspace/ui/components/button";
import { cn } from "@workspace/ui/lib/utils";
import {
  api,
  type RunnerDto,
  type SearchRunnersChartsResponseDto,
  type SearchSourcesResponseDto,
} from "@workspace/api-client";
import { SourcesTable } from "@/components/sources-table";
import { ScansView } from "@/components/scans-view";
import { TabCard, tabCardListClass } from "@/components/tab-card";
import { useRunnerWebSocket } from "@/hooks/use-runner-websocket";
import { useTranslation } from "@/hooks/use-translation";
import { useUrlParams } from "@/lib/url-filters";
import { PageHeading } from "@/components/page-title";

/** undefined while loading, null when it could not be read. */
type Totals<T> = T | null | undefined;

/**
 * The connected systems and their scans, as two cards that are tabs (`?tab=`),
 * like the assets page. A switch keeps the rest of the address: search and scan
 * status mean the same in both lists, and each leaves the other's filters be.
 */
export default function SourcesPage() {
  const { t } = useTranslation();
  const router = useRouter();
  const { searchParams, setParams } = useUrlParams();
  const tab = searchParams.get("tab") === "scans" ? "scans" : "sources";
  const [sources, setSources] =
    useState<Totals<SearchSourcesResponseDto["totals"]>>(undefined);
  const [scans, setScans] =
    useState<Totals<SearchRunnersChartsResponseDto["totals"]>>(undefined);

  const loadSources = useCallback(async () => {
    try {
      // The totals cover the whole workspace, whatever the page of rows.
      const response = await api.searchSources({ page: { skip: 0, limit: 1 } });
      setSources(response.totals);
    } catch (error) {
      console.error("Failed to load source totals:", error);
      setSources(null);
    }
  }, []);
  const loadScans = useCallback(async () => {
    try {
      const response = await api.searchRunnersCharts({
        windowDays: 7,
        options: { topSourcesLimit: 1 },
      });
      setScans(response.totals);
    } catch (error) {
      console.error("Failed to load scan totals:", error);
      setScans(null);
    }
  }, []);

  useEffect(() => {
    void loadScans();
  }, [loadScans]);
  useEffect(() => {
    // The sources table reports its totals itself.
    if (tab === "scans") void loadSources();
  }, [loadSources, tab]);

  // A running scan reports its progress often; only a new status changes a count.
  const statuses = useRef(new Map<string, RunnerDto["status"]>());
  const onRunner = useCallback(
    (runner: RunnerDto) => {
      if (statuses.current.get(runner.id) === runner.status) return;
      statuses.current.set(runner.id, runner.status);
      void loadSources();
      void loadScans();
    },
    [loadScans, loadSources],
  );
  useRunnerWebSocket({
    trackRunnersList: false,
    onRunnerUpdate: onRunner,
    onRunnerCreated: onRunner,
  });

  return (
    <div className="space-y-6">
      <div className="flex items-center justify-between gap-3">
        <div className="flex items-center gap-3">
          <Database className="size-7" />
          <PageHeading>{t("sources.title")}</PageHeading>
        </div>
        <Button onClick={() => router.push(nsPath("/sources/new"))}>
          <Plus className="mr-2 h-4 w-4" />
          {t("sources.addSource")}
        </Button>
      </div>

      <Tabs
        value={tab}
        onValueChange={(next) => setParams({ tab: next })}
        className="gap-6"
      >
        <TabsList
          className={cn(tabCardListClass, "sm:grid-cols-2")}
          aria-label={t("sources.tabs.label")}
        >
          <TabCard
            value="sources"
            testId="sources-tab-sources"
            icon={Database}
            label={t("sources.title")}
            count={cardCount(sources, sources?.total)}
            sub={cardSub(
              sources,
              sources &&
                t("sources.tabs.sourcesSub", {
                  healthy: sources.healthy.toLocaleString(),
                  errors: sources.errors.toLocaleString(),
                  running: sources.running.toLocaleString(),
                }),
            )}
          />
          <TabCard
            value="scans"
            testId="sources-tab-scans"
            icon={ScanSearch}
            label={t("scans.title")}
            count={cardCount(scans, scans?.totalRuns)}
            sub={cardSub(
              scans,
              scans &&
                t("sources.tabs.scansSub", {
                  running: scans.running.toLocaleString(),
                  queued: scans.queued.toLocaleString(),
                  failed: scans.failed.toLocaleString(),
                }),
            )}
          />
        </TabsList>
        <TabsContent value="sources">
          <SourcesTable onTotalsChange={setSources} />
        </TabsContent>
        <TabsContent value="scans">
          <ScansView />
        </TabsContent>
      </Tabs>
    </div>
  );
}

/** The card's number: a placeholder (null) while loading, a dash when it failed. */
function cardCount(totals: Totals<object>, value: number | undefined) {
  if (totals === undefined) return null;
  return value === undefined ? "—" : value.toLocaleString();
}

function cardSub(totals: Totals<object>, text: string | null | undefined) {
  return totals === undefined ? null : (text ?? "");
}
