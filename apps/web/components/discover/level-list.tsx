"use client";

import * as React from "react";
import { ChevronRight, Compass, ExternalLink, Loader2, Maximize2 } from "lucide-react";
import {
  api,
  SearchAssetsSortByEnum,
  SearchAssetsSortOrderEnum,
  type ExploreOverviewNodeDto,
  type ExploreOverviewResponseDto,
  type SearchAssetsRequestInputDto,
} from "@workspace/api-client";
import { Button } from "@workspace/ui/components";
import { cn } from "@workspace/ui/lib/utils";
import { useTranslation } from "@/hooks/use-translation";
import { ownName, placeOf } from "@/lib/asset-map";
import { FindingsMark, NodeIcon, useNodeName, useNodePlace } from "./asset-map-nodes";

const PAGE = 50;

interface Row {
  key: string;
  name: string;
  title: string;
  node: ExploreOverviewNodeDto;
}

/**
 * Every asset of a level that has more than it has cards, a page at a time,
 * by name: the asset list's own search, narrowed to the place shown.
 */
function useLevelAssets(data: ExploreOverviewResponseDto, request: SearchAssetsRequestInputDto | null) {
  const paged = data.shows === "asset" && data.more > 0;
  const key = paged ? JSON.stringify([data.at, request]) : null;
  const [state, setState] = React.useState<{ key: string | null; items: ExploreOverviewNodeDto[]; total: number }>({
    key: null,
    items: [],
    total: 0,
  });
  const [failed, setFailed] = React.useState(false);
  const [wanted, setWanted] = React.useState({ key: null as string | null, pages: 1 });
  const pages = wanted.key === key ? wanted.pages : 1;
  const sample = data.nodes.find((n) => !n.outside);

  React.useEffect(() => {
    if (!key || !request) return;
    let live = true;
    const place = placeOf(data.at);
    setFailed(false);
    api
      .searchAssets({
        ...request,
        assets: {
          ...request.assets,
          sourceId: place.sourceId ?? request.assets?.sourceId,
          schema: place.schema === undefined ? request.assets?.schema : [place.schema ?? ""],
        },
        page: {
          skip: (pages - 1) * PAGE,
          limit: PAGE,
          sortBy: SearchAssetsSortByEnum.Name,
          sortOrder: SearchAssetsSortOrderEnum.Asc,
        },
        options: { ...request.options, excludeFindings: true },
      })
      .then((res) => {
        if (!live) return;
        const items = res.items.map(
          ({ asset }): ExploreOverviewNodeDto => ({
            key: `a:${asset.id}`,
            kind: "asset",
            label: asset.name,
            sourceId: asset.sourceId,
            sourceName: sample?.sourceName ?? "",
            schema: sample?.schema ?? null,
            assetId: asset.id,
            assetType: asset.assetType,
            total: 1,
            connected: 0,
            findings: 0,
            upstream: 0,
            downstream: 0,
            outside: false,
          }),
        );
        setState((s) => ({ key, total: res.total, items: pages > 1 && s.key === key ? [...s.items, ...items] : items }));
      })
      .catch(() => live && setFailed(true));
    return () => {
      live = false;
    };
    // `key` stands for the place and the question.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [key, pages]);

  const current = state.key === key;
  return {
    paged,
    items: current ? state.items : [],
    total: current ? state.total : 0,
    loading: paged && !failed && (!current || state.items.length < Math.min(pages * PAGE, state.total)),
    failed,
    more: () => setWanted({ key, pages: pages + 1 }),
  };
}

/**
 * Beside the map: what the level is, what is selected on it, and everything
 * in it by name, whether or not it has a card.
 */
export const LevelList = React.forwardRef<
  HTMLDivElement,
  {
    data: ExploreOverviewResponseDto;
    request: SearchAssetsRequestInputDto | null;
    selected: string | null;
    onSelect: (node: ExploreOverviewNodeDto) => void;
    onEnter: (node: ExploreOverviewNodeDto) => void;
    /** The page of an asset. */
    assetHref: (assetId: string) => string;
    /** What the map's colours say about the selected card. */
    about?: React.ReactNode;
    className?: string;
  }
>(function LevelList({ data, request, selected, onSelect, onEnter, assetHref, about, className }, ref) {
  const { t } = useTranslation();
  const nameOf = useNodeName();
  const placeText = useNodePlace();
  const assets = useLevelAssets(data, request);
  const picked = selected ? data.nodes.find((n) => n.key === selected) : undefined;

  const rows = React.useMemo<Row[]>(() => {
    const list = assets.paged ? assets.items : [...data.nodes.filter((n) => !n.outside), ...data.rest];
    const out = list.map((node) => ({
      key: node.key,
      node,
      name: node.kind === "asset" ? ownName(node.label, node.schema) : nameOf(node),
      title: node.label || nameOf(node),
    }));
    return assets.paged ? out : out.sort((a, b) => a.name.localeCompare(b.name, undefined, { numeric: true }));
  }, [assets.items, assets.paged, data, nameOf]);

  const last = data.trail[data.trail.length - 1];
  return (
    <aside ref={ref} className={cn("flex min-h-0 flex-col bg-card", className)} data-testid="level-list">
      <header className="border-b-2 border-border px-3 py-2.5">
        <h2 className="truncate text-sm font-bold">{last ? last.label || t("assets.schemaNone") : t("assets.discover.root")}</h2>
        <p className="font-mono text-[11px] text-muted-foreground" data-testid="discover-summary">
          {t("assets.discover.counts", { total: data.level.total.toLocaleString(), connected: data.level.connected.toLocaleString() })}
          {data.level.findings > 0 && ` · ${t("assets.discover.findings", { count: data.level.findings.toLocaleString() })}`}
        </p>
        {data.ranked && <p className="text-[11px] text-muted-foreground">{t("assets.discover.ranked", { count: data.total.toLocaleString() })}</p>}
      </header>

      <ul data-testid="level-rows" className="min-h-0 flex-1 overflow-y-auto overscroll-contain py-1">
        {rows.map((row) => (
          <li key={row.key} className={cn("group flex items-center", row.key === selected && "bg-accent text-accent-foreground")}>
            <button
              type="button"
              className={cn("flex min-w-0 flex-1 items-center gap-2 py-1.5 pl-3 text-left", row.key !== selected && "hover:bg-muted")}
              title={row.title}
              aria-pressed={row.key === selected}
              onClick={() => onSelect(row.node)}
              onDoubleClick={() => onEnter(row.node)}
              data-testid="level-row"
            >
              <NodeIcon node={row.node} className="size-3.5 shrink-0" />
              <span className="min-w-0 flex-1 truncate font-mono text-xs">{row.name}</span>
              {row.node.kind !== "asset" && (
                <span className="font-mono text-[11px] tabular-nums opacity-70">{row.node.total.toLocaleString()}</span>
              )}
              {!assets.paged && row.node.kind === "asset" && (
                <span className="font-mono text-[11px]">
                  <FindingsMark count={row.node.findings} title={t("assets.discover.openFindings", { count: row.node.findings })} />
                </span>
              )}
            </button>
            <button
              type="button"
              className="flex size-7 shrink-0 items-center justify-center opacity-50 hover:opacity-100"
              aria-label={t("assets.discover.openName", { name: row.name })}
              onClick={() => onEnter(row.node)}
            >
              <ChevronRight className="size-3.5" aria-hidden />
            </button>
          </li>
        ))}
        {assets.failed && <li className="px-3 py-2 text-xs text-destructive">{t("assets.discover.listFailed")}</li>}
        {assets.loading ? (
          <li className="flex justify-center py-3">
            <Loader2 className="size-4 animate-spin text-muted-foreground" aria-label={t("assets.loading")} />
          </li>
        ) : (
          assets.paged &&
          rows.length < assets.total && (
            <li className="px-3 py-2">
              <Button size="sm" variant="outline" className="h-8 w-full rounded-[4px]" onClick={assets.more} data-testid="level-list-more">
                {t("assets.discover.showMore", { shown: rows.length.toLocaleString(), total: assets.total.toLocaleString() })}
              </Button>
            </li>
          )
        )}
      </ul>

      {/* Always as high: the rows must not move between the two clicks of a double click. */}
      <section className="h-[204px] shrink-0 overflow-y-auto border-t-2 border-border bg-background px-3 py-3" data-testid="discover-card">
        {!picked ? (
          <p className="text-xs text-muted-foreground">{t("assets.discover.howTo")}</p>
        ) : (
          <>
          <div className="flex items-start gap-2">
            <NodeIcon node={picked} className="mt-0.5 size-4 shrink-0" />
            <div className="min-w-0 flex-1">
              <div className="break-all font-mono text-[13px] font-bold leading-snug">{nameOf(picked)}</div>
              <div className="text-[11px] text-muted-foreground">
                {[placeText(picked), picked.kind === "asset" && picked.schema ? picked.sourceName : null].filter(Boolean).join(" · ")}
              </div>
            </div>
          </div>
          {picked.kind !== "places" && (
            <>
              <p className="mt-2 text-xs">
                {picked.kind === "asset"
                  ? t("assets.discover.flow", { up: picked.upstream.toLocaleString(), down: picked.downstream.toLocaleString() })
                  : t("assets.discover.counts", { total: picked.total.toLocaleString(), connected: picked.connected.toLocaleString() })}
                {picked.findings > 0 &&
                  ` · ${t(picked.kind === "asset" ? "assets.discover.openFindings" : "assets.discover.findings", { count: picked.findings.toLocaleString() })}`}
              </p>
              {about}
              <div className="mt-2.5 flex flex-wrap gap-2">
                <Button size="sm" className="h-8 gap-1.5 rounded-[4px]" onClick={() => onEnter(picked)}>
                  {picked.kind === "asset" ? <Compass className="size-3.5" aria-hidden /> : <Maximize2 className="size-3.5" aria-hidden />}
                  {t(picked.kind === "asset" ? "assets.discover.explore" : "assets.discover.open")}
                </Button>
                {picked.assetId && (
                  <Button size="sm" variant="outline" className="h-8 gap-1.5 rounded-[4px]" asChild>
                    <a href={assetHref(picked.assetId)} target="_blank" rel="noopener noreferrer" title={t("explore.newTab")}>
                      <ExternalLink className="size-3.5" aria-hidden />
                      {t("explore.openAsset")}
                    </a>
                  </Button>
                )}
              </div>
            </>
          )}
          </>
        )}
      </section>
    </aside>
  );
});
