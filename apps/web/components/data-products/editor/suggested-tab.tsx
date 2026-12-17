"use client";

import * as React from "react";
import {
  GitBranch,
  GripVertical,
  KeyRound,
  Link2,
  Loader2,
  Plus,
  Search,
  Sparkles,
  Type,
  type LucideIcon,
} from "lucide-react";
import { toast } from "sonner";
import type { VisualQueryTable } from "@workspace/schemas/visual-query";
import { Button, SourceIcon } from "@workspace/ui/components";
import { useInstanceSettings } from "@/components/instance-settings-provider";
import { useTranslation } from "@/hooks/use-translation";
import {
  apiErrorMessage,
  suggestDataProductInputs,
  type DataProductInputSuggestionDto,
  type DataProductInputSuggestionReasonDto,
} from "@/lib/data-products";
import {
  catalogTableFor,
  type QueryCatalog,
  type QueryCatalogTable,
} from "@/lib/data-query";
import { SCHEMA_DRAG_MIME } from "@/components/visual-schema/types";

const REASON_ICON: Record<
  DataProductInputSuggestionReasonDto["kind"],
  LucideIcon
> = {
  words: Type,
  search: Search,
  foreign_key: Link2,
  lineage: GitBranch,
  key_column: KeyRound,
};

/** Shown at first; the weaker matches are one click away. */
const FIRST = 6;

/**
 * In the canvas's left panel: tables and Data Products that fit the name and description, then what is
 * connected to the ones on the canvas, each with its reason, to drag in or add
 * with a click. It works without AI; with a provider set up, AI can sort and explain the same list.
 */
export function SuggestedTab({
  name,
  description,
  productId,
  catalog,
  tables,
  onAdd,
}: {
  name: string;
  description: string;
  productId?: string;
  catalog: QueryCatalog;
  /** The tables on the canvas. */
  tables: VisualQueryTable[];
  onAdd: (table: QueryCatalogTable) => void;
}) {
  const { t } = useTranslation();
  const { settings } = useInstanceSettings();
  const aiConfigured = Boolean(
    settings.agentAiProviderConfigId || settings.aiProviderConfigId,
  );
  const [suggestions, setSuggestions] = React.useState<
    DataProductInputSuggestionDto[]
  >([]);
  const [byAi, setByAi] = React.useState(false);
  const [loading, setLoading] = React.useState(false);
  const [asking, setAsking] = React.useState(false);
  const [failed, setFailed] = React.useState(false);
  const [showAll, setShowAll] = React.useState(false);
  /** The newest request wins, whichever answers last. */
  const latest = React.useRef(0);

  const picked = [...new Set(tables.map((table) => table.assetId))]
    .sort()
    .join(",");
  const hasText = Boolean(name.trim() || description.trim());
  const ready = hasText || Boolean(picked);

  const load = React.useCallback(
    async (useAi: boolean) => {
      const nth = ++latest.current;
      const result = await suggestDataProductInputs({
        name: name.trim() || undefined,
        description: description.trim() || undefined,
        pickedAssetIds: picked ? picked.split(",") : [],
        productId,
        useAi: useAi || undefined,
      });
      if (nth !== latest.current) return null;
      setSuggestions(result.suggestions);
      setByAi(result.byAi);
      setFailed(false);
      return result;
    },
    [name, description, picked, productId],
  );

  React.useEffect(() => {
    if (!ready) {
      latest.current++;
      setSuggestions([]);
      setLoading(false);
      return;
    }
    let alive = true;
    setLoading(true);
    const timer = setTimeout(() => {
      load(false)
        .catch(() => alive && setFailed(true))
        .finally(() => alive && setLoading(false));
    }, 500);
    return () => {
      alive = false;
      clearTimeout(timer);
    };
  }, [ready, load]);

  const askAi = async () => {
    setAsking(true);
    try {
      const result = await load(true);
      if (result && !result.byAi) {
        toast.info(t("dataProducts.suggest.aiUnavailable"));
      }
    } catch (err) {
      toast.error(await apiErrorMessage(err));
    } finally {
      setAsking(false);
    }
  };

  const shown = suggestions.flatMap((suggestion) => {
    const table = catalogTableFor(catalog, suggestion.assetId);
    return table ? [{ suggestion, table }] : [];
  });

  return (
    <div className="flex h-full flex-col gap-3 overflow-y-auto p-3">
      <div className="flex items-start justify-between gap-2">
        <p className="text-[11px] text-muted-foreground">
          {t("dataProducts.suggest.description")}
        </p>
        {aiConfigured && shown.length > 0 && (
          <Button
            size="sm"
            variant="outline"
            className="h-7 shrink-0 text-xs"
            disabled={asking || loading}
            onClick={() => void askAi()}
            data-testid="dp-suggest-ai"
          >
            {asking ? (
              <Loader2 className="mr-1 size-3 animate-spin" aria-hidden />
            ) : (
              <Sparkles className="mr-1 size-3" aria-hidden />
            )}
            {t("dataProducts.suggest.askAi")}
          </Button>
        )}
      </div>

      {shown.length > 0 ? (
        <ul
          className="space-y-1.5"
          aria-busy={loading}
          data-testid="dp-suggestions"
        >
          {(showAll ? shown : shown.slice(0, FIRST)).map(
            ({ suggestion, table }) => (
              <li
                key={suggestion.assetId}
                draggable
                onDragStart={(event) => {
                  event.dataTransfer.setData(
                    SCHEMA_DRAG_MIME,
                    JSON.stringify({ assetIds: [suggestion.assetId] }),
                  );
                  event.dataTransfer.effectAllowed = "copy";
                }}
                className="group flex cursor-grab items-start gap-2 rounded-[4px] border-2 border-border bg-card p-2 hover:border-foreground/40 active:cursor-grabbing"
                data-testid={`dp-suggestion-${suggestion.assetId}`}
              >
                <GripVertical
                  className="mt-0.5 size-3.5 shrink-0 text-muted-foreground"
                  aria-hidden
                />
                <div className="min-w-0 flex-1 space-y-1">
                  <div className="flex items-center gap-1.5">
                    <SourceIcon source={suggestion.sourceType} size="sm" />
                    <span
                      className="min-w-0 truncate font-mono text-xs font-semibold"
                      title={suggestion.sqlName}
                    >
                      {suggestion.sqlName.split(".").slice(1).join(".")}
                    </span>
                  </div>
                  <p className="text-[11px] text-muted-foreground">
                    {t("dataProducts.suggest.columns", {
                      source: suggestion.sourceName,
                      count: suggestion.columnCount,
                    })}
                  </p>
                  {suggestion.note && (
                    <p className="text-[11px]">{suggestion.note}</p>
                  )}
                  <ul className="space-y-0.5">
                    {suggestion.reasons.map((reason, index) => {
                      const Icon = REASON_ICON[reason.kind];
                      return (
                        <li
                          key={`${reason.kind}-${index}`}
                          className="flex items-start gap-1.5 text-[11px] text-muted-foreground"
                        >
                          <Icon className="mt-0.5 size-3 shrink-0" aria-hidden />
                          <span className="min-w-0 break-words">
                            {t(`dataProducts.suggest.reason.${reason.kind}`, {
                              via: reason.via ?? "",
                              terms: (reason.terms ?? []).join(", "),
                            })}
                          </span>
                        </li>
                      );
                    })}
                  </ul>
                </div>
                <Button
                  size="icon"
                  variant="outline"
                  className="size-7 shrink-0"
                  onClick={() => onAdd(table)}
                  aria-label={t("dataProducts.suggest.add", {
                    name: suggestion.sqlName,
                  })}
                  title={t("dataProducts.suggest.add", {
                    name: suggestion.sqlName,
                  })}
                  data-testid={`dp-add-suggestion-${suggestion.assetId}`}
                >
                  <Plus className="size-3.5" aria-hidden />
                </Button>
              </li>
            ),
          )}
        </ul>
      ) : (
        <p
          className="rounded-[4px] border border-dashed border-border px-3 py-6 text-center text-xs text-muted-foreground"
          data-testid="dp-suggestions-empty"
        >
          {loading ? (
            <span className="inline-flex items-center gap-2">
              <Loader2 className="size-3.5 animate-spin" aria-hidden />
              {t("dataProducts.suggest.loading")}
            </span>
          ) : (
            t(
              failed
                ? "dataProducts.suggest.failed"
                : ready
                  ? "dataProducts.suggest.none"
                  : "dataProducts.suggest.needsText",
            )
          )}
        </p>
      )}
      {!showAll && shown.length > FIRST && (
        <Button
          size="sm"
          variant="ghost"
          className="h-7 shrink-0 text-xs"
          onClick={() => setShowAll(true)}
          data-testid="dp-suggestions-more"
        >
          {t("dataProducts.suggest.more", { count: shown.length - FIRST })}
        </Button>
      )}
      {byAi && shown.length > 0 && (
        <p className="text-[11px] text-muted-foreground">
          {t("dataProducts.suggest.byAi")}
        </p>
      )}
    </div>
  );
}
