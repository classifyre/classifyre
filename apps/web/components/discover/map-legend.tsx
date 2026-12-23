"use client";

import * as React from "react";
import { Copy, Filter, Loader2, Search, X } from "lucide-react";
import type { ExploreOverlayResponseDto, ExploreOverlayTermDto } from "@workspace/api-client";
import { Input, Popover, PopoverContent, PopoverTrigger } from "@workspace/ui/components";
import { cn } from "@workspace/ui/lib/utils";
import { useTranslation } from "@/hooks/use-translation";
import type { TranslationKey } from "@/i18n";
import { DUPLICATE_COLOR, MAP_OVERLAYS, type MapOverlay } from "@/lib/map-overlay";
import { lookupTerms, type LookupHit } from "@/lib/semantic-api";

const ENTITY = "entity:";

/** A legend entry in words: entities of a type and "no scheme" have no name of their own. */
export function useEntryName() {
  const { t } = useTranslation();
  return React.useCallback(
    (entry: Pick<ExploreOverlayTermDto, "key" | "label">) =>
      entry.label ||
      (entry.key.startsWith(ENTITY)
        ? t(`assets.discover.overlay.entities.${entry.key.slice(ENTITY.length)}` as TranslationKey)
        : entry.key === "-"
          ? t("assets.discover.overlay.noScheme")
          : entry.key),
    [t],
  );
}

/** Square for a concept, round for a named thing. */
export function Swatch({ color, round, className }: { color: string; round: boolean; className?: string }) {
  return (
    <span
      aria-hidden
      className={cn("size-2.5 shrink-0", round ? "rounded-full" : "rounded-[2px]", className)}
      style={{ backgroundColor: color }}
    />
  );
}

/** Colour by: nothing, the glossary, duplicates. */
export function OverlayPicker({ value, onChange }: { value: MapOverlay | null; onChange: (by: MapOverlay | null) => void }) {
  const { t } = useTranslation();
  return (
    <div role="radiogroup" aria-label={t("assets.discover.overlay.by")} className="flex items-center gap-2" data-testid="map-overlay">
      <span className="text-sm text-muted-foreground" aria-hidden>
        {t("assets.discover.overlay.by")}
      </span>
      <div className="flex h-9 overflow-hidden rounded-[4px] border-2 border-border">
        {([null, ...MAP_OVERLAYS] as const).map((by) => (
          <button
            key={by ?? "none"}
            type="button"
            role="radio"
            aria-checked={value === by}
            onClick={() => onChange(by)}
            className={cn(
              "border-l-2 border-border px-2.5 text-sm first:border-l-0",
              value === by ? "bg-foreground font-bold text-background" : "bg-card hover:bg-muted",
            )}
          >
            {t(`assets.discover.overlay.${by ?? "none"}`)}
          </button>
        ))}
      </div>
    </div>
  );
}

/** A term or scheme the map is narrowed to. */
export function MeaningChip({ label, onRemove }: { label: string; onRemove: () => void }) {
  const { t } = useTranslation();
  return (
    <span className="flex h-7 max-w-[260px] items-center gap-1 rounded-[4px] border-2 border-foreground bg-card pl-2 pr-1 text-xs" data-testid="meaning-chip">
      <Filter className="size-3 shrink-0" aria-hidden />
      <span className="truncate font-bold">{label}</span>
      <button
        type="button"
        className="flex size-5 shrink-0 items-center justify-center rounded-[3px] hover:bg-muted"
        aria-label={t("assets.discover.overlay.remove", { name: label })}
        onClick={onRemove}
      >
        <X className="size-3" aria-hidden />
      </button>
    </span>
  );
}

/** Any term or entity of the glossary, by name, alias or code. */
function TermFinder({ onPick }: { onPick: (key: string) => void }) {
  const { t } = useTranslation();
  const [open, setOpen] = React.useState(false);
  const [query, setQuery] = React.useState("");
  const [found, setFound] = React.useState<{ query: string; hits: LookupHit[] }>({ query: "", hits: [] });
  const asked = query.trim();
  React.useEffect(() => {
    if (asked.length < 2) return;
    let live = true;
    const timer = window.setTimeout(() => {
      lookupTerms(asked, { limit: 20 })
        .catch(() => [])
        .then((hits) => live && setFound({ query: asked, hits }));
    }, 200);
    return () => {
      live = false;
      window.clearTimeout(timer);
    };
  }, [asked]);
  const hits = asked.length < 2 ? [] : found.hits;
  return (
    <Popover open={open} onOpenChange={setOpen}>
      <PopoverTrigger asChild>
        <button
          type="button"
          className="ml-auto flex h-7 items-center gap-1.5 rounded-[3px] px-2 text-xs hover:bg-muted"
          data-testid="term-finder"
        >
          <Search className="size-3.5" aria-hidden />
          {t("assets.discover.overlay.find")}
        </button>
      </PopoverTrigger>
      <PopoverContent align="end" className="w-[300px] rounded-[4px] border-2 p-2 shadow-none">
        <Input
          autoFocus
          value={query}
          onChange={(e) => setQuery(e.target.value)}
          placeholder={t("assets.discover.overlay.find")}
          aria-label={t("assets.discover.overlay.find")}
          className="h-8 rounded-[4px]"
        />
        <ul className="mt-1 max-h-[260px] overflow-y-auto">
          {hits.map((hit) => (
            <li key={hit.id}>
              <button
                type="button"
                className="flex w-full items-center gap-2 rounded-[3px] px-2 py-1.5 text-left text-xs hover:bg-muted"
                onClick={() => {
                  onPick(hit.key);
                  setOpen(false);
                  setQuery("");
                }}
              >
                <span className="min-w-0 flex-1 truncate font-bold">{hit.term}</span>
                <span className="shrink-0 truncate text-muted-foreground">
                  {hit.kind === "ENTITY" ? t(`glossary.entityTypes.${hit.entityType}` as TranslationKey) : hit.scheme?.name}
                </span>
              </button>
            </li>
          ))}
          {asked.length >= 2 && found.query === asked && !hits.length && (
            <li className="px-2 py-1.5 text-xs text-muted-foreground">{t("assets.discover.overlay.notFound")}</li>
          )}
        </ul>
      </PopoverContent>
    </Popover>
  );
}

/**
 * What the colours on the map mean, and the way to use them: click an entry to
 * light the cards that carry it, or narrow the map and the list to it.
 */
export function MapLegend({
  by,
  overlay,
  colors,
  loading,
  failed,
  total,
  lit,
  onLight,
  onFilter,
  onFindTerm,
}: {
  by: MapOverlay;
  overlay: ExploreOverlayResponseDto | null;
  colors: Map<string, string>;
  loading: boolean;
  failed: boolean;
  /** Assets of the level. */
  total: number;
  lit: string | null;
  onLight: (node: string | null) => void;
  onFilter: (entry: ExploreOverlayTermDto) => void;
  onFindTerm: (key: string) => void;
}) {
  const { t } = useTranslation();
  const nameOf = useEntryName();
  const counts = { count: (overlay?.assets ?? 0).toLocaleString(), total: total.toLocaleString() };
  return (
    <section
      className="flex max-h-[104px] shrink-0 flex-wrap items-center gap-x-1 gap-y-0.5 overflow-y-auto border-b-2 border-border bg-card px-2 py-1.5"
      data-testid="map-legend"
    >
      <p className="mr-2 flex min-h-7 items-center gap-1.5 px-1 text-xs text-muted-foreground">
        {by === "duplicates" && <Copy className="size-3.5 shrink-0" style={{ color: DUPLICATE_COLOR }} aria-hidden />}
        {failed
          ? t("assets.discover.overlay.failed")
          : !overlay
            ? t("assets.loading")
            : overlay.assets === 0
              ? t(`assets.discover.overlay.empty.${by}`)
              : t(`assets.discover.overlay.count.${by === "duplicates" ? "duplicates" : (overlay.legendOf ?? "term")}`, counts)}
        {loading && <Loader2 className="size-3.5 animate-spin" aria-hidden />}
      </p>
      {overlay?.legend.map((entry) => {
        const name = nameOf(entry);
        const on = lit === entry.node;
        return (
          <span key={entry.node} className={cn("flex h-7 max-w-[260px] items-center rounded-[3px]", on && "bg-accent text-accent-foreground")}>
            <button
              type="button"
              aria-pressed={on}
              title={entry.scheme ? `${name} · ${entry.scheme}` : name}
              className={cn("flex h-full min-w-0 items-center gap-1.5 rounded-[3px] pl-2 pr-1", !on && "hover:bg-muted", lit && !on && "opacity-50")}
              onClick={() => onLight(on ? null : entry.node)}
              data-testid="legend-entry"
            >
              <Swatch color={colors.get(entry.node)!} round={entry.kind === "ENTITY"} />
              <span className="min-w-0 truncate text-xs">{name}</span>
              <span className="font-mono text-[11px] tabular-nums opacity-70">{entry.assets.toLocaleString()}</span>
            </button>
            <button
              type="button"
              className="flex h-full w-6 shrink-0 items-center justify-center rounded-[3px] opacity-40 hover:bg-muted hover:opacity-100 focus-visible:opacity-100"
              aria-label={t("assets.discover.overlay.only", { name })}
              title={t("assets.discover.overlay.only", { name })}
              onClick={() => onFilter(entry)}
              data-testid="legend-filter"
            >
              <Filter className="size-3" aria-hidden />
            </button>
          </span>
        );
      })}
      {!!overlay?.more && (
        <span className="px-1 text-[11px] text-muted-foreground">
          {t("assets.discover.overlay.more", { count: overlay.more.toLocaleString() })}
        </span>
      )}
      {by === "glossary" && <TermFinder onPick={onFindTerm} />}
    </section>
  );
}
