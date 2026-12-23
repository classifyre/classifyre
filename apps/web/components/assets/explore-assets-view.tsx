"use client";

import { Suspense, useCallback, useEffect, useMemo, useRef, useState } from "react";
import Link from "next/link";
import { Loader2, Waypoints } from "lucide-react";
import type { ExploreOverviewNodeDto, SearchAssetsRequestInputDto } from "@workspace/api-client";
import { EmptyState, Switch } from "@workspace/ui/components";
import { AssetsTable } from "@/components/assets-table";
import { AssetMap } from "@/components/discover/asset-map";
import { LevelList } from "@/components/discover/level-list";
import { MapTrail } from "@/components/discover/map-trail";
import { MapLegend, MeaningChip, OverlayPicker, Swatch, useEntryName } from "@/components/discover/map-legend";
import { useMeaningNames, useOverlay } from "@/components/discover/use-overlay";
import { useOverview } from "@/components/discover/use-overview";
import { EXPLORE_URL_KEYS, ExploreWorkspace, SavedViewsMenu, type ExploreHere } from "@/components/explore/explore-workspace";
import { TermLink } from "@/components/glossary/glossary-ui";
import { useFullBleedHeight } from "@/hooks/use-full-bleed-height";
import { useTranslation } from "@/hooks/use-translation";
import { readExploreView } from "@/lib/explore";
import { cardStrips, legendColors, overlayHighlight, readOverlay, type CardStrip, type MapOverlay } from "@/lib/map-overlay";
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
  const [question, setQuestion] = useState<SearchAssetsRequestInputDto | null>(null);
  const terms = searchParams.getAll("term");
  const schemes = searchParams.getAll("scheme");
  const products = searchParams.getAll("product");
  const narrower = searchParams.get("narrower") === "1";
  const meaning = JSON.stringify([terms, schemes, narrower, products]);
  const request = useMemo<SearchAssetsRequestInputDto | null>(() => {
    const [term, scheme, includeNarrower, product] = JSON.parse(meaning) as [string[], string[], boolean, string[]];
    if (!question || (!term.length && !scheme.length && !product.length)) return question;
    return {
      ...question,
      assets: {
        ...question.assets,
        ...(term.length ? { term, includeNarrower } : {}),
        ...(scheme.length ? { scheme } : {}),
        ...(product.length ? { product } : {}),
      },
    };
  }, [meaning, question]);
  const { data, loading, error } = useOverview(focused ? null : request, at, pick);
  const [lineageOnly, setLineageOnly] = useState(false);
  const linked = useMemo(() => new Set(data?.edges.flatMap((e) => [e.from, e.to])), [data]);

  // A pick in the address is the selection until something else is clicked.
  const [selection, setSelection] = useState<{ level: string; key: string | null } | null>(null);
  const level = `${data?.at ?? ""}|${pick ?? ""}`;
  const selected = selection?.level === level ? selection.key : pick ? `a:${pick}` : null;
  const select = (key: string | null) => setSelection({ level, key });

  // ── What is laid over it ──────────────────────────────────────────────────
  const by = readOverlay(searchParams.get("by"));
  const { overlay, loading: reading, failed } = useOverlay(focused ? null : request, data, by);
  const [litEntry, setLitEntry] = useState<string | null>(null);
  const lit = overlay?.legend.some((e) => e.node === litEntry) ? litEntry : null;
  const colors = useMemo(() => legendColors(overlay?.legend ?? [], overlay?.legendOf ?? null), [overlay]);
  const strips = useMemo(
    () => (overlay && data ? cardStrips(overlay, colors, new Map(data.nodes.map((n) => [n.key, n.total])), lit) : undefined),
    [colors, data, lit, overlay],
  );
  const highlight = useMemo(() => overlayHighlight(overlay, lit, selected), [lit, overlay, selected]);
  const entryName = useEntryName();
  const entries = useMemo(() => new Map(overlay?.legend.map((e) => [e.node, e])), [overlay]);
  const says = useCallback(
    (strip: CardStrip) => strip.terms.map((node) => entryName(entries.get(node)!)).join(" · "),
    [entries, entryName],
  );
  const names = useMeaningNames(terms, schemes, products);
  const pickedStrip = selected ? strips?.get(selected) : undefined;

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
    if (node.assetId) {
      // Up close on what the colours were about.
      setHere(null);
      const close = by === "glossary" ? "meaning" : by === "duplicates" ? by : null;
      setParams({ seeds: node.assetId, view: close, kinds: null, saved: null }, "push");
    }
    else go(node.key);
  };
  const steps = data?.trail ?? [];
  // Up close: what it is about, and the way back to its level. Opened from a
  // link there is no level yet: its source is.
  const [here, setHere] = useState<ExploreHere | null>(null);
  const [actions, setActions] = useState<HTMLElement | null>(null);
  const wayBack =
    steps.length || !here?.sourceId ? steps : [{ key: `s:${here.sourceId}`, label: here.sourceName ?? "" }];
  const parent = steps.length > 1 ? steps[steps.length - 2]!.key : null;
  // At the top, or in the only source there is, there is nowhere up to go.
  const canUp = steps.length > 1 || (!!data && data.at !== null && data.level.total < data.total);

  return (
    <div ref={rootRef} className="flex min-h-[560px] flex-col gap-3" data-testid="explore-assets-view">
      {!focused && !linkedSource && (
        <Suspense>
          <AssetsTable preset="explore" filtersOnly onRequestChange={setQuestion} />
        </Suspense>
      )}

      <div className="flex min-h-9 flex-wrap items-center gap-x-4 gap-y-2">
        <MapTrail
          steps={focused ? wayBack : steps}
          here={focused ? (here?.title ?? t("assets.discover.closeUp")) : undefined}
          onGo={go}
        />
        {loading && !focused && <Loader2 className="size-3.5 animate-spin text-muted-foreground" aria-label={t("assets.loading")} />}
        {!focused &&
          schemes.map((key) => (
            <MeaningChip
              key={`scheme:${key}`}
              label={names.get(`scheme:${key}`) ?? entryName({ key, label: "" })}
              onRemove={() => setParams({ scheme: schemes.filter((d) => d !== key) }, "push")}
            />
          ))}
        {!focused &&
          terms.map((key) => (
            <MeaningChip
              key={`term:${key}`}
              label={names.get(`term:${key}`) ?? key}
              onRemove={() => {
                const left = terms.filter((x) => x !== key);
                setParams({ term: left, ...(left.length ? {} : { narrower: null }) }, "push");
              }}
            />
          ))}
        {!focused &&
          products.map((slug) => (
            <MeaningChip
              key={`product:${slug}`}
              label={names.get(`product:${slug}`) ?? slug}
              onRemove={() => setParams({ product: products.filter((p) => p !== slug) }, "push")}
            />
          ))}
        <div className="ml-auto flex flex-wrap items-center gap-x-4 gap-y-2">
          {!focused && (
            <OverlayPicker
              value={by}
              onChange={(next: MapOverlay | null) => {
                setLitEntry(null);
                setParams({ by: next });
              }}
            />
          )}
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
          {focused && <div ref={setActions} className="flex items-center gap-1.5" />}
        </div>
      </div>

      {focused ? (
        <Suspense>
          <ExploreWorkspace embedded onZoomedOut={() => go(at ?? wayBack[0]?.key ?? null)} actionsIn={actions} onHere={setHere} />
        </Suspense>
      ) : (
        <div className="flex min-h-0 flex-1 flex-col overflow-hidden rounded-[4px] border-2 border-border">
          {by && data && data.level.total > 0 && (
            <MapLegend
              by={by}
              overlay={overlay}
              colors={colors}
              loading={reading}
              failed={failed}
              total={data.level.total}
              lit={lit}
              onLight={setLitEntry}
              onFilter={(entry) =>
                setParams(
                  entry.kind === "PRODUCT"
                    ? { product: entry.key }
                    : overlay?.legendOf === "scheme"
                    ? { scheme: entry.key, term: null, narrower: null }
                    : { term: entry.key, scheme: null, narrower: null },
                  "push",
                )
              }
              onFindTerm={(key) => setParams({ term: [...new Set([...terms, key])], scheme: null }, "push")}
            />
          )}
          <div className="flex min-h-0 flex-1">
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
                strips={strips}
                says={says}
                highlight={highlight}
                onSelect={(key) => {
                  setLitEntry(null);
                  select(key);
                }}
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
              about={
                pickedStrip &&
                (pickedStrip.duplicates ? (
                  <p className="mt-1.5 text-xs">
                    {selected?.startsWith("a:")
                      ? t("assets.discover.overlay.has")
                      : t("assets.discover.overlay.onCard", { count: pickedStrip.duplicates.toLocaleString() })}
                    {highlight && ` ${t("assets.discover.overlay.twins")}`}
                  </p>
                ) : (
                  <ul className="mt-2 flex max-h-24 flex-wrap gap-x-3 gap-y-1 overflow-y-auto text-xs">
                    {pickedStrip.terms.map((node) => {
                      const entry = entries.get(node)!;
                      return (
                        <li key={node} className="flex min-w-0 items-center gap-1.5">
                          <Swatch color={colors.get(node)!} round={entry.kind === "ENTITY"} />
                          {overlay?.legendOf === "term" ? (
                            <TermLink termKey={entry.key}>{entryName(entry)}</TermLink>
                          ) : entry.kind === "PRODUCT" ? (
                            <Link className="hover:underline" href={nsPath(`/data-products/${entry.key}`)}>
                              {entryName(entry)}
                            </Link>
                          ) : (
                            entryName(entry)
                          )}
                        </li>
                      );
                    })}
                  </ul>
                ))
              }
              onSelect={(node) => {
                setLitEntry(null);
                // Without a card of its own yet: ask for one, with what is next to it.
                if (node.assetId && !data.nodes.some((n) => n.key === node.key)) setParams({ pick: node.assetId }, "push");
                else select(node.key);
              }}
              onEnter={enter}
              assetHref={(id) => nsPath(`/assets/${id}`)}
            />
          )}
          </div>
        </div>
      )}
    </div>
  );
}
