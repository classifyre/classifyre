"use client";

import { useState } from "react";
import { FileText } from "lucide-react";
import { Tabs, TabsContent } from "@workspace/ui/components";
import { useTranslation } from "@/hooks/use-translation";
import { StatsFreshness } from "@/components/stats-freshness";
import { useStatsFreshness } from "@/hooks/use-stats-freshness";
import { useAssetsOverview } from "@/lib/governance";
import { useUrlParams } from "@/lib/url-filters";
import {
  ASSETS_TABS,
  AssetTabCards,
  type AssetsTab,
} from "@/components/assets/asset-tab-cards";
import { RawAssetsView } from "@/components/assets/raw-assets-view";
import { GovernedAssetsView } from "@/components/assets/governed-assets-view";
import { ExploreAssetsView } from "@/components/assets/explore-assets-view";
import { OVERLAY_URL_KEYS } from "@/lib/map-overlay";
import { EXPLORE_URL_KEYS } from "@/components/explore/explore-workspace";
import { PageHeading } from "@/components/page-title";

/**
 * The asset list's filters and the map's view in the URL: a tab switch
 * starts them afresh.
 */
const TABLE_PARAMS = [
  ...EXPLORE_URL_KEYS,
  ...OVERLAY_URL_KEYS,
  "at",
  "pick",
  "state",
  "promoted",
  "q",
  "source",
  "schema",
  "detector",
  "findingSeverity",
  "governance",
  "status",
  "responsible",
  "sortBy",
  "sortOrder",
] as const;

/**
 * Discover Assets, three ways (`?tab=`): Explore — the entrance: a map of the
 * assets, one level at a time, with the lineage between them; Raw — everything
 * scanned; Governed — what someone owns, scanned or shared, with its usage.
 * Raw and Governed are the same asset list; the dashboard's numbers open it
 * with the same filter (`?governance=`, `?responsible=me`).
 *
 * The tab follows the URL rather than leading it, so the list of the tab
 * switched to mounts on the cleared filters, not on the last tab's.
 */
export default function AssetsPage() {
  const { t } = useTranslation();
  const { searchParams, setParams } = useUrlParams();
  // Bumped when a rollup rebuild lands so the numbers are read again.
  const [statsToken, setStatsToken] = useState(0);
  const stats = useStatsFreshness(() => setStatsToken((token) => token + 1));
  const overview = useAssetsOverview(statsToken);
  const param = searchParams.get("tab");
  const tab: AssetsTab = (ASSETS_TABS as readonly string[]).includes(
    param ?? "",
  )
    ? (param as AssetsTab)
    : "explore";

  const switchTab = (next: string) => {
    if (next === tab) return;
    setParams({
      tab: next,
      ...Object.fromEntries(TABLE_PARAMS.map((key) => [key, null])),
    });
  };

  return (
    <div className={tab === "explore" ? "space-y-3" : "space-y-6"}>
      <div className="flex flex-wrap items-center gap-3">
        <FileText className="size-7" />
        <PageHeading>
          {t("nav.assets")}
        </PageHeading>
        <div className="ml-auto">
          <StatsFreshness
            refreshedAt={stats.refreshedAt}
            isBuilt={stats.isBuilt}
            source={stats.source}
            onRefresh={stats.refresh}
            isRefreshing={stats.isRefreshing}
          />
        </div>
      </div>

      <Tabs value={tab} onValueChange={switchTab} className={tab === "explore" ? "gap-3" : "gap-6"}>
        <AssetTabCards overview={overview.data} compact={tab === "explore"} />
        <TabsContent value="raw">
          <RawAssetsView statsToken={statsToken} />
        </TabsContent>
        <TabsContent value="governed">
          <GovernedAssetsView />
        </TabsContent>
        <TabsContent value="explore">
          <ExploreAssetsView />
        </TabsContent>
      </Tabs>
    </div>
  );
}
