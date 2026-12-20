"use client";

import * as React from "react";
import { Sparkles } from "lucide-react";
import { Button } from "@workspace/ui/components/button";
import { cn } from "@workspace/ui/lib/utils";
import { useTranslation } from "@/hooks/use-translation";
import type { VisualSchemaAi, VisualSchemaResultApi } from "../types";

/**
 * Every result column at a glance, in the inspector when nothing is
 * selected: what it is called, its type, what it says it holds and whether
 * anything feeds it. One click opens a column; the chat can be asked to
 * describe one, all those without a description, or to find their sources.
 */
export function ResultColumnsOverview({
  result,
  canEdit,
  ai,
  onSelect,
}: {
  result: VisualSchemaResultApi;
  canEdit: boolean;
  ai?: VisualSchemaAi;
  onSelect: (name: string) => void;
}) {
  const { t } = useTranslation();
  const rows = result.rows;
  const undescribed = rows
    .filter((row) => !row.description?.trim())
    .map((row) => row.name);
  const unsourced = rows.filter((row) => row.source.kind === "none").length;
  const canAsk = Boolean(ai && canEdit);
  const busy = ai?.busy ?? false;

  return (
    <section className="space-y-2" data-testid="vs-result-columns">
      <div className="flex items-baseline justify-between gap-2">
        <h3 className="font-mono text-[10px] font-semibold uppercase tracking-wider text-muted-foreground">
          {t("visualSchema.properties.resultColumns.title")}
        </h3>
        <span className="font-mono text-[10px] tabular-nums text-muted-foreground">
          {rows.length}
        </span>
      </div>

      {rows.length === 0 ? (
        <p className="text-xs text-muted-foreground">
          {t("visualSchema.properties.resultColumns.empty")}
        </p>
      ) : null}

      {canAsk &&
      (undescribed.length > 0 || (unsourced > 0 && result.fillWithAi)) ? (
        <div className="flex flex-wrap gap-1.5">
          {undescribed.length > 0 ? (
            <Button
              type="button"
              size="sm"
              variant="outline"
              className="h-7 rounded-[4px] px-2 text-xs"
              disabled={busy}
              onClick={() =>
                ai!.ask({ kind: "describe-columns", columns: undescribed })
              }
              data-testid="vs-columns-describe-all"
            >
              <Sparkles aria-hidden className="mr-1 size-3.5" />
              {undescribed.length === rows.length
                ? t("visualSchema.properties.resultColumns.describeAll")
                : t("visualSchema.properties.resultColumns.describeMissing", {
                    count: undescribed.length,
                  })}
            </Button>
          ) : null}
          {unsourced > 0 && result.fillWithAi ? (
            <Button
              type="button"
              size="sm"
              variant="outline"
              className="h-7 rounded-[4px] px-2 text-xs"
              disabled={busy}
              onClick={result.fillWithAi}
              data-testid="vs-columns-fill-sources"
            >
              <Sparkles aria-hidden className="mr-1 size-3.5" />
              {t("visualSchema.properties.resultColumns.findSources", {
                count: unsourced,
              })}
            </Button>
          ) : null}
        </div>
      ) : null}

      {rows.length > 0 ? (
        <ul className="divide-y divide-border/60 overflow-hidden rounded-[4px] border border-border/60">
          {rows.map((row) => {
            const type = row.type && row.type !== "any" ? row.type : null;
            const description = row.description?.trim();
            const noSource = row.source.kind === "none";
            return (
              <li
                key={row.name}
                className="group flex items-start gap-1 bg-background hover:bg-muted/40"
                data-testid={`vs-result-columns-row-${row.name}`}
              >
                <button
                  type="button"
                  onClick={() => onSelect(row.name)}
                  className="min-w-0 flex-1 px-2.5 py-2 text-left outline-none focus-visible:bg-muted"
                >
                  <span className="flex items-baseline gap-1.5">
                    <span className="min-w-0 truncate font-mono text-xs font-semibold">
                      {row.name}
                    </span>
                    {type ? (
                      <span className="shrink-0 font-mono text-[10px] text-muted-foreground">
                        {t(`visualSchema.result.types.${type}`)}
                      </span>
                    ) : null}
                  </span>
                  <span
                    className={cn(
                      "mt-0.5 block text-[11px] leading-4",
                      description
                        ? "line-clamp-2 text-muted-foreground"
                        : "italic text-muted-foreground/70",
                    )}
                  >
                    {description ||
                      t("visualSchema.properties.resultColumns.noDescription")}
                  </span>
                  {noSource ? (
                    <span className="mt-0.5 block text-[11px] leading-4 text-amber-700 dark:text-amber-400">
                      {t("visualSchema.properties.resultColumns.noSource")}
                    </span>
                  ) : null}
                </button>
                {canAsk ? (
                  <button
                    type="button"
                    onClick={() =>
                      ai!.ask({ kind: "describe-columns", columns: [row.name] })
                    }
                    disabled={busy}
                    title={t(
                      "visualSchema.properties.resultColumns.describeOne",
                    )}
                    aria-label={`${t("visualSchema.properties.resultColumns.describeOne")}: ${row.name}`}
                    className="m-1.5 flex size-7 shrink-0 items-center justify-center rounded-[4px] text-muted-foreground outline-none hover:bg-muted hover:text-foreground focus-visible:ring-2 focus-visible:ring-ring/50 disabled:opacity-40"
                    data-testid={`vs-result-columns-describe-${row.name}`}
                  >
                    <Sparkles aria-hidden className="size-3.5" />
                  </button>
                ) : null}
              </li>
            );
          })}
        </ul>
      ) : null}
    </section>
  );
}
