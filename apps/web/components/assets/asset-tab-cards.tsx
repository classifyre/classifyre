"use client";

import { useEffect, useState } from "react";
import { Database, ShieldCheck, Waypoints } from "lucide-react";
import { api } from "@workspace/api-client";
import type { AssetsOverviewDto } from "@workspace/api-client";
import { TabsList } from "@workspace/ui/components";
import { cn } from "@workspace/ui/lib/utils";
import { TabCard, tabCardListClass } from "@/components/tab-card";
import { useTranslation } from "@/hooks/use-translation";

export const ASSETS_TABS = ["explore", "raw", "governed"] as const;
export type AssetsTab = (typeof ASSETS_TABS)[number];

/**
 * The three views of the assets page, as cards that are tabs: each shows
 * what is behind it, and the URL keeps the one picked (`?tab=`). The Explore
 * map comes first: it is where Discover Assets opens. `compact`: one line
 * each, where the map needs the room.
 */
export function AssetTabCards({
  overview,
  compact = false,
}: {
  overview: AssetsOverviewDto | null;
  compact?: boolean;
}) {
  const { t } = useTranslation();
  // null while loading: the card keeps its height with a skeleton.
  const n = (value: number | undefined) =>
    value === undefined ? null : value.toLocaleString();
  // Explore's card counts what was kept of it: the saved views.
  const [savedViews, setSavedViews] = useState<number | undefined>(undefined);
  useEffect(() => {
    let live = true;
    api.explore
      .exploreControllerListViews()
      .then((views) => live && setSavedViews(views.length))
      .catch(() => live && setSavedViews(0));
    return () => {
      live = false;
    };
  }, []);

  return (
    <TabsList
      className={cn(tabCardListClass, "sm:grid-cols-3")}
      aria-label={t("assets.tabs.label")}
    >
      <TabCard
        compact={compact}
        value="explore"
        testId="assets-tab-explore"
        icon={Waypoints}
        label={t("assets.explore.tab")}
        // A count of saved views says nothing of the map while it is open.
        count={compact ? null : n(savedViews)}
        sub={t("assets.explore.tabSub")}
      />
      <TabCard
        compact={compact}
        value="raw"
        testId="assets-tab-raw"
        icon={Database}
        label={t("assets.tabs.raw")}
        count={n(overview?.raw.total)}
        sub={
          overview
            ? t("assets.tabs.rawSub", {
                new: overview.raw._new.toLocaleString(),
                updated: overview.raw.updated.toLocaleString(),
              })
            : null
        }
      />
      <TabCard
        compact={compact}
        value="governed"
        testId="assets-tab-governed"
        icon={ShieldCheck}
        label={t("assets.tabs.governed")}
        count={n(overview?.governance.governed)}
        sub={
          overview
            ? t("assets.tabs.governedSub", {
                certified: overview.governance.certified.toLocaleString(),
                failing: overview.governance.failing.toLocaleString(),
              })
            : null
        }
      />
    </TabsList>
  );
}
