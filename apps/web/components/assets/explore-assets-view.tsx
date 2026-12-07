"use client";

import { Suspense, useCallback, useEffect, useMemo, useRef, useState } from "react";
import { useRouter } from "next/navigation";
import { ArrowLeft } from "lucide-react";
import { api, type SearchAssetsRequestInputDto } from "@workspace/api-client";
import { Button } from "@workspace/ui/components";
import { AssetsTable } from "@/components/assets-table";
import { OverviewMap } from "@/components/discover/overview-map";
import { useOverview } from "@/components/discover/use-overview";
import {
  EXPLORE_URL_KEYS,
  ExploreWorkspace,
  SavedViewsMenu,
} from "@/components/explore/explore-workspace";
import { useTranslation } from "@/hooks/use-translation";
import { EXPLORE_MAX_SEEDS, readExploreView, type ExploreViewName } from "@/lib/explore";
import { useNsPath } from "@/lib/ns-path";
import { useUrlParams } from "@/lib/url-filters";

/** Whether `key` sits inside the opened node `parent` (a schema in a source, a bucket in a schema). */
const isInside = (key: string, parent: string) => {
  const rest = parent.slice(2);
  if (parent.startsWith("s:")) return key.startsWith(`g:${rest}/`) || key.startsWith(`b:${rest}/`);
  if (parent.startsWith("g:")) return key.startsWith(`b:${rest}/`);
  return false;
};

/**
 * Discover Assets (the Explore tab, the assets page's entrance): the map on
 * top, the asset list under it, one question for both.
 *
 * The list's filters (search, source, schema, governance, …) are what the map
 * draws: every match, as a dot or inside a cluster that opens in place. Pick
 * rows (or double-click a dot) to explore their connections up close — the
 * neighbourhood canvas with column lineage — and go back to the map from
 * there. Map and list share the address, so a view can be linked.
 */
export function ExploreAssetsView() {
  const { t } = useTranslation();
  const router = useRouter();
  const nsPath = useNsPath();
  const { searchParams, setParams } = useUrlParams();
  const mapRef = useRef<HTMLDivElement | null>(null);
  const listRef = useRef<HTMLDivElement | null>(null);

  const view = readExploreView(new URLSearchParams(searchParams.toString()));
  const focused = view.seeds.length > 0 || !!view.saved;
  const onMap = useMemo(
    () => new Set(focused ? view.seeds : []),
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [focused, view.seeds.join(",")],
  );

  // ── The map follows the list ──────────────────────────────────────────
  const [request, setRequest] = useState<SearchAssetsRequestInputDto | null>(null);
  // What is opened, kept in the address (`open=`) so a view of the map can be linked.
  const openParam = searchParams.get("open");
  const [expand, setExpandState] = useState<string[] | null>(() =>
    openParam === null ? null : openParam.split(",").filter(Boolean),
  );
  const setExpand = useCallback(
    (next: string[] | null) => {
      setExpandState(next);
      setParams({ open: next === null ? null : next.join(",") });
    },
    [setParams],
  );
  const [connectedOnly, setConnectedOnly] = useState(false);
  const [fitToken, setFitToken] = useState(0);
  const [narrowTo, setNarrowTo] = useState<{ sourceId: string; schema?: string | null; at: number } | null>(null);
  const overview = useOverview(focused ? null : request, expand, connectedOnly);

  // A new question starts the map afresh: the server opens what fits. The
  // first one is the page loading, which keeps what the address opened; the
  // same question told twice is not a new one.
  const asked = useRef<string | null>(null);
  const onRequestChange = useCallback(
    (next: SearchAssetsRequestInputDto) => {
      const key = JSON.stringify(next);
      if (asked.current === key) return;
      if (asked.current !== null) setExpand(null);
      asked.current = key;
      setRequest(next);
      setFitToken((n) => n + 1);
    },
    [setExpand],
  );

  const [sourceNames, setSourceNames] = useState<ReadonlyMap<string, string>>(new Map());
  useEffect(() => {
    let live = true;
    api.sources
      .sourcesControllerListSources()
      .then((list) => {
        if (!live) return;
        const rows = (list ?? []) as Array<{ id?: string; name?: string }>;
        setSourceNames(new Map(rows.flatMap((s) => (s.id ? [[s.id, s.name || s.id] as [string, string]] : []))));
      })
      .catch(() => undefined);
    return () => {
      live = false;
    };
  }, []);

  const opened = expand ?? overview.data?.expanded ?? [];
  const openNode = (key: string) => setExpand([...new Set([...opened, key])]);
  const collapse = (key: string) => setExpand(opened.filter((k) => k !== key && !isInside(k, key)));

  // ── Up close ──────────────────────────────────────────────────────────
  const explore = (ids: string[], next: ExploreViewName | null = null) => {
    setParams({
      seeds: ids.slice(0, EXPLORE_MAX_SEEDS).join(","),
      view: next,
      kinds: null,
      saved: null,
    });
    mapRef.current?.scrollIntoView({ behavior: "smooth", block: "start" });
  };
  // Beside what is explored, not instead of it; the oldest go when it is full.
  const addToMap = (ids: string[]) => {
    const current = focused ? view.seeds : [];
    const next = [...current, ...ids.filter((id) => !current.includes(id))];
    setParams({ seeds: next.slice(-EXPLORE_MAX_SEEDS).join(","), saved: null });
    mapRef.current?.scrollIntoView({ behavior: "smooth", block: "start" });
  };
  // Back to the map: the list's own search (`q`) stays.
  const backToMap = () =>
    setParams(Object.fromEntries(EXPLORE_URL_KEYS.filter((key) => key !== "q").map((key) => [key, null])));
  const savedViews = <SavedViewsMenu current={view.saved} onOpen={(id) => setParams({ saved: id })} />;

  return (
    <div className="space-y-6" data-testid="explore-assets-view">
      <div ref={mapRef} className="scroll-mt-4">
        {focused ? (
          <div className="space-y-3">
            <Button
              size="sm"
              variant="outline"
              className="h-9 gap-1.5 rounded-[4px] border-2 font-mono text-xs uppercase tracking-[0.08em]"
              onClick={backToMap}
              data-testid="discover-back"
            >
              <ArrowLeft className="size-3.5" aria-hidden />
              {t("assets.discover.backToMap")}
            </Button>
            <Suspense>
              <ExploreWorkspace embedded />
            </Suspense>
          </div>
        ) : (
          <OverviewMap
            data={overview.data}
            loading={overview.loading}
            error={overview.error}
            sourceNames={sourceNames}
            connectedOnly={connectedOnly}
            onConnectedOnly={(value) => {
              setConnectedOnly(value);
              setExpand(null);
              setFitToken((n) => n + 1);
            }}
            fitToken={fitToken}
            onOpen={openNode}
            onCollapse={collapse}
            onCollapseAll={() => setExpand([])}
            onShowInList={(sourceId, schema) => {
              setNarrowTo({ sourceId, schema, at: Date.now() });
              listRef.current?.scrollIntoView({ behavior: "smooth", block: "start" });
            }}
            onExplore={(ids) => explore(ids)}
            onOpenAsset={(id) => router.push(nsPath(`/assets/${id}`))}
            actions={savedViews}
          />
        )}
      </div>

      <div ref={listRef} className="scroll-mt-4">
        <Suspense>
          <AssetsTable
            preset="explore"
            onExplore={explore}
            onAddToMap={addToMap}
            onMap={onMap}
            onRequestChange={onRequestChange}
            narrowTo={narrowTo}
          />
        </Suspense>
      </div>
    </div>
  );
}
