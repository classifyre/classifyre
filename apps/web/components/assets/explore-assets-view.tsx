"use client";

import { Suspense, useCallback, useEffect, useMemo, useRef, useState } from "react";
import { useRouter } from "next/navigation";
import { Loader2, Waypoints } from "lucide-react";
import type { ExploreOverviewNodeDto, SearchAssetsRequestInputDto } from "@workspace/api-client";
import { EmptyState, Switch } from "@workspace/ui/components";
import { AssetsTable } from "@/components/assets-table";
import { AssetMap } from "@/components/discover/asset-map";
import { LevelList } from "@/components/discover/level-list";
import { MapTrail } from "@/components/discover/map-trail";
import { useOverview } from "@/components/discover/use-overview";
import { EXPLORE_URL_KEYS, ExploreWorkspace, SavedViewsMenu } from "@/components/explore/explore-workspace";
import { useFullBleedHeight } from "@/hooks/use-full-bleed-height";
import { useTranslation } from "@/hooks/use-translation";
import { readExploreView } from "@/lib/explore";
import { useNsPath } from "@/lib/ns-path";
import { useUrlParams } from "@/lib/url-filters";

/** The close-up's own part of the address, dropped (the search stays: it is the map's). */
const NO_CLOSE_UP = Object.fromEntries(EXPLORE_URL_KEYS.filter((key) => key !== "q").map((key) => [key, null]));

/** The page's own padding under the map. */
const BELOW = 16;

/**
 * Discover Assets (the Explore tab): the workspace's assets as a map read one
 * level at a time — sources, their schemas, their assets — with everything of
 * the level listed beside it, and each asset up close with its columns.
 *
 * The address says where you are (`at`, `pick`, `seeds`), so Back goes back
 * and a level can be linked. The filters above ask the question map and list
 * both answer.
 */
export function ExploreAssetsView() {
  const { t } = useTranslation();
  const router = useRouter();
  const nsPath = useNsPath();
  const { searchParams, setParams } = useUrlParams();
  const rootRef = useRef<HTMLDivElement | null>(null);
  const listRef = useRef<HTMLDivElement | null>(null);
  useFullBleedHeight(rootRef, BELOW);

  const view = readExploreView(new URLSearchParams(searchParams.toString()));
  const focused = view.seeds.length > 0 || !!view.saved;
  const at = searchParams.get("at");
  const pick = searchParams.get("pick");

  // A link that filters by source or schema means that place on the map.
  const linkedSource = searchParams.get("source");
  const linkedSchema = searchParams.get("schema");
  useEffect(() => {
    if (!linkedSource) return;
    setParams({
      at: linkedSchema === null ? `s:${linkedSource}` : `g:${linkedSource}/${linkedSchema}`,
      source: null,
      schema: null,
    });
  }, [linkedSchema, linkedSource, setParams]);

  // ── The level ─────────────────────────────────────────────────────────────
  const [request, setRequest] = useState<SearchAssetsRequestInputDto | null>(null);
  const { data, loading, error } = useOverview(focused ? null : request, at, pick);
  const [lineageOnly, setLineageOnly] = useState(false);
  const linked = useMemo(() => new Set(data?.edges.flatMap((e) => [e.from, e.to])), [data]);

  // A pick in the address is the selection until something else is clicked.
  const [selection, setSelection] = useState<{ level: string; key: string | null } | null>(null);
  const level = `${data?.at ?? ""}|${pick ?? ""}`;
  const selected = selection?.level === level ? selection.key : pick ? `a:${pick}` : null;
  const select = (key: string | null) => setSelection({ level, key });

  const go = useCallback(
    (next: string | null) => {
      // Already on its way there (a zoom asks more than once).
      if (next === at && !pick && !focused) return;
      setParams(
        {
          ...NO_CLOSE_UP,
          at: next,
          pick: null,
        },
        "push",
      );
    },
    [at, focused, pick, setParams],
  );
  const enter = (node: ExploreOverviewNodeDto) => {
    if (node.assetId) setParams({ seeds: node.assetId, view: null, kinds: null, saved: null }, "push");
    else go(node.key);
  };
  const steps = data?.trail ?? [];
  const parent = steps.length > 1 ? steps[steps.length - 2]!.key : null;
  // At the top, or in the only source there is, there is nowhere up to go.
  const canUp = steps.length > 1 || (!!data && data.at !== null && data.level.total < data.total);

  return (
    <div ref={rootRef} className="flex min-h-[560px] flex-col gap-3" data-testid="explore-assets-view">
      {!focused && !linkedSource && (
        <Suspense>
          <AssetsTable preset="explore" filtersOnly onRequestChange={setRequest} />
        </Suspense>
      )}

      <div className="flex min-h-9 flex-wrap items-center gap-x-4 gap-y-2">
        <MapTrail
          steps={steps}
          here={focused ? t("assets.discover.closeUp") : undefined}
          onGo={go}
        />
        {loading && !focused && <Loader2 className="size-3.5 animate-spin text-muted-foreground" aria-label={t("assets.loading")} />}
        <div className="ml-auto flex flex-wrap items-center gap-2">
          {!focused && (
            <label className="flex h-9 cursor-pointer items-center gap-2 px-1 text-sm">
              <Switch checked={lineageOnly} onCheckedChange={setLineageOnly} data-testid="discover-lineage-only" />
              {t("assets.discover.lineageOnly")}
            </label>
          )}
          <SavedViewsMenu
            current={view.saved}
            onOpen={(id) => setParams({ ...NO_CLOSE_UP, saved: id }, "push")}
          />
        </div>
      </div>

      {focused ? (
        <Suspense>
          <ExploreWorkspace embedded onZoomedOut={() => go(at)} />
        </Suspense>
      ) : (
        <div className="flex min-h-0 flex-1 overflow-hidden rounded-[4px] border-2 border-border">
          <div className="relative min-w-0 flex-1">
            {error ? (
              <div className="p-4 text-sm text-destructive">{error}</div>
            ) : !data ? (
              <div className="flex h-full items-center justify-center text-muted-foreground">
                <Loader2 className="size-5 animate-spin" aria-hidden />
              </div>
            ) : data.level.total === 0 ? (
              <div className="flex h-full items-center justify-center">
                <EmptyState
                  icon={Waypoints}
                  title={t("assets.discover.emptyTitle")}
                  description={
                    data.total > 0
                      ? t("assets.discover.emptyHere", { count: data.total.toLocaleString() })
                      : t("assets.discover.emptyHint")
                  }
                  action={data.total > 0 ? { label: t("assets.discover.searchAll"), onClick: () => go(null) } : undefined}
                />
              </div>
            ) : lineageOnly && linked.size === 0 ? (
              <div className="flex h-full items-center justify-center">
                <EmptyState
                  icon={Waypoints}
                  title={t("assets.discover.noLineageTitle")}
                  description={t("assets.discover.noLineageHint")}
                  action={{ label: t("assets.discover.showAll"), onClick: () => setLineageOnly(false) }}
                />
              </div>
            ) : (
              <AssetMap
                className="size-full"
                data={data}
                lineageOnly={lineageOnly}
                selected={selected}
                onSelect={select}
                onEnter={enter}
                onUp={canUp ? () => go(parent) : undefined}
                onMore={() => listRef.current?.querySelector<HTMLElement>("li button")?.focus()}
              />
            )}
          </div>
          {data && data.level.total > 0 && (
            <LevelList
              ref={listRef}
              className="w-[300px] shrink-0 border-l-2 border-border"
              data={data}
              request={request}
              selected={selected}
              onSelect={(node) => {
                // Without a card of its own yet: ask for one, with what is next to it.
                if (node.assetId && !data.nodes.some((n) => n.key === node.key)) setParams({ pick: node.assetId }, "push");
                else select(node.key);
              }}
              onEnter={enter}
              onOpenAsset={(id) => router.push(nsPath(`/assets/${id}`))}
            />
          )}
        </div>
      )}
    </div>
  );
}
