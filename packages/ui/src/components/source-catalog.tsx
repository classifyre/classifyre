"use client";

import * as React from "react";
import {
  Code2,
  Database,
  ScanLine,
  Search,
  SquareTerminal,
} from "lucide-react";
import { Badge } from "./badge";
import { Button } from "./button";
import { Card, CardContent } from "./card";
import { Input } from "./input";
import { SourceIcon } from "./source-icon";
import { Tooltip, TooltipContent, TooltipTrigger } from "./tooltip";
import { isEngineSourceType } from "@workspace/schemas/engine-sources";
import { isQueryableSourceType } from "@workspace/schemas/queryable-sources";
import { isStorageSourceType } from "@workspace/schemas/storage-sources";
import { cn } from "@workspace/ui/lib/utils";
import {
  SOURCE_CATEGORY_META,
  SOURCE_CATEGORY_ORDER,
  type SourceCatalogEntry,
} from "@workspace/ui/lib/source-catalog";

export interface SourceCatalogCopy {
  heading: string;
  subheading: string;
  matches: string;
  sources: string;
  searchPlaceholder: string;
  clear: string;
  /** Sources whose tables answer SQL, and those that are only scanned. */
  queryable: string;
  queryableHint: string;
  scanOnly: string;
  scanOnlyHint: string;
  /** One that is not read at all: workflows run their code on it. */
  runsCode: string;
  runsCodeHint: string;
  /** One that workflows can write to. */
  keepsResults: string;
}

const DEFAULT_COPY: SourceCatalogCopy = {
  heading: "Source Catalog",
  subheading: "Pick connector by category",
  matches: "Matches",
  sources: "Sources",
  searchPlaceholder: "Search sources, categories, or capabilities",
  clear: "Clear",
  queryable: "Query with SQL",
  queryableHint:
    "Classifyre scans this source and lets people query it with SQL: masked, access-controlled and logged.",
  scanOnly: "Scan only",
  scanOnlyHint:
    "Classifyre scans this source. It cannot be queried with SQL yet.",
  runsCode: "Runs code",
  runsCodeHint:
    "Workflows run their code here. Classifyre neither scans nor queries it.",
  keepsResults: "Workflows can keep results here",
};

function sourceUsage(type: string, text: SourceCatalogCopy) {
  if (isEngineSourceType(type)) return [text.runsCode, text.runsCodeHint];
  return isQueryableSourceType(type)
    ? [text.queryable, text.queryableHint]
    : [text.scanOnly, text.scanOnlyHint];
}

type SourceCatalogProps = {
  entries: SourceCatalogEntry[];
  onSelect?: (type: string) => void;
  emptyTitle?: string;
  emptyDescription?: string;
  /** Chrome copy overrides, so a translated site can localize the catalog. */
  copy?: Partial<SourceCatalogCopy>;
};

function toGroupedEntries(entries: SourceCatalogEntry[]) {
  const grouped = SOURCE_CATEGORY_ORDER.map((category) => {
    const items = entries.filter((entry) => entry.category === category);
    return [category, items] as const;
  });

  return grouped.filter(([, items]) => items.length > 0);
}

/** The mark for "can be queried with SQL" or "scan only". Name it beside it. */
export function QueryMark({ queryable }: { queryable: boolean }) {
  const Icon = queryable ? SquareTerminal : ScanLine;
  return (
    <span
      className={cn(
        "inline-flex h-6 w-6 shrink-0 items-center justify-center rounded-[4px] border",
        queryable
          ? "border-black bg-[#b7ff00] text-black"
          : "border-border bg-transparent text-muted-foreground",
      )}
    >
      <Icon aria-hidden className="h-3.5 w-3.5" />
    </span>
  );
}

export function SourceCatalog({
  entries,
  onSelect,
  emptyTitle = "No sources found",
  emptyDescription = "Try a different keyword like SQL, BI, web, or chat.",
  copy,
}: SourceCatalogProps) {
  const text = React.useMemo(() => ({ ...DEFAULT_COPY, ...copy }), [copy]);
  const [searchQuery, setSearchQuery] = React.useState("");
  const normalizedSearch = searchQuery.trim().toLowerCase();

  const filteredEntries = React.useMemo(() => {
    if (!normalizedSearch) {
      return entries;
    }

    return entries.filter((entry) => {
      const categoryMeta = SOURCE_CATEGORY_META[entry.category];
      const searchable = [
        entry.label,
        entry.description,
        entry.type,
        categoryMeta.label,
        categoryMeta.description,
        sourceUsage(entry.type, text)[0],
        ...entry.keywords,
      ].join(" ");

      return searchable.toLowerCase().includes(normalizedSearch);
    });
  }, [entries, normalizedSearch, text]);

  const groupedEntries = React.useMemo(
    () => toGroupedEntries(filteredEntries),
    [filteredEntries],
  );

  return (
    <div className="space-y-4">
      <Card className="p-4">
        <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
          <div className="space-y-1">
            <div className="text-[10px] font-mono uppercase tracking-[0.18em] text-muted-foreground">
              {text.heading}
            </div>
            <div className="text-sm font-semibold uppercase tracking-[0.06em]">
              {text.subheading}
            </div>
          </div>
          <Badge className="rounded-[4px] border border-black bg-[#b7ff00] text-black">
            {filteredEntries.length} {text.matches}
          </Badge>
        </div>
        <div className="relative mt-3">
          <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-muted-foreground" />
          <Input
            value={searchQuery}
            onChange={(event) => setSearchQuery(event.target.value)}
            placeholder={text.searchPlaceholder}
            className="h-10 rounded-[4px] border-2 border-black pl-9 text-sm focus-visible:ring-0"
          />
          {searchQuery ? (
            <Button
              type="button"
              variant="ghost"
              onClick={() => setSearchQuery("")}
              className="absolute right-1 top-1/2 h-7 -translate-y-1/2 rounded-[4px] px-2 text-xs"
            >
              {text.clear}
            </Button>
          ) : null}
        </div>
        {/* What the two marks mean, for anyone who cannot hover a card. */}
        <div className="mt-3 flex flex-wrap items-center gap-x-5 gap-y-2 text-xs text-muted-foreground">
          <span className="inline-flex items-center gap-2">
            <QueryMark queryable />
            {text.queryable}
          </span>
          <span className="inline-flex items-center gap-2">
            <QueryMark queryable={false} />
            {text.scanOnly}
          </span>
        </div>
      </Card>

      {groupedEntries.length === 0 ? (
        <Card className="border-dashed border-black bg-muted/30 px-6 py-8 text-center">
          <p className="text-sm font-semibold uppercase tracking-[0.08em]">
            {emptyTitle}
          </p>
          <p className="mt-1 text-sm text-muted-foreground">
            {emptyDescription}
          </p>
        </Card>
      ) : (
        <div className="space-y-4">
          {groupedEntries.map(([category, categoryEntries]) => {
            const categoryMeta = SOURCE_CATEGORY_META[category];

            return (
              <Card key={category} className="p-0 bg-background">
                <section>
                  <div className="flex flex-col gap-2 border-b-2 border-border bg-foreground px-4 py-3 sm:flex-row sm:items-center sm:justify-between">
                    <div>
                      <h3 className="text-xs font-mono font-bold uppercase tracking-[0.12em] text-primary-foreground">
                        {categoryMeta.label}
                      </h3>
                      <p className="text-[10px] font-mono text-primary-foreground/60">
                        {categoryMeta.description}
                      </p>
                    </div>
                    <Badge className="w-fit rounded-[4px] border-2 border-black bg-[#b7ff00] text-[10px] uppercase tracking-[0.16em] text-black">
                      {categoryEntries.length} {text.sources}
                    </Badge>
                  </div>

                  <CardContent className="grid gap-3 p-4 md:grid-cols-2 xl:grid-cols-3">
                    {categoryEntries.map((entry) => {
                      const queryable = isQueryableSourceType(entry.type);
                      const [use, useHint] = sourceUsage(entry.type, text);
                      const sharedClassName = cn(
                        "group text-left rounded-[6px]",
                        "focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-black focus-visible:ring-offset-2",
                      );

                      const innerContent = (
                        <Card clickable className="h-full p-3">
                          <div className="flex items-center gap-3">
                            <div className="inline-flex h-8 w-8 items-center justify-center rounded-[4px] border-2 border-black bg-card">
                              <SourceIcon source={entry.icon} size="sm" />
                            </div>
                            <div className="min-w-0 flex-1 text-sm font-semibold">
                              {entry.label}
                            </div>
                            <Tooltip>
                              <TooltipTrigger asChild>
                                <span
                                  data-testid={`source-query-${entry.type}`}
                                  data-queryable={queryable}
                                >
                                  {isEngineSourceType(entry.type) ? (
                                    <Code2
                                      className="size-4 text-muted-foreground"
                                      aria-hidden
                                    />
                                  ) : (
                                    <QueryMark queryable={queryable} />
                                  )}
                                  <span className="sr-only">{use}</span>
                                </span>
                              </TooltipTrigger>
                              <TooltipContent>{useHint}</TooltipContent>
                            </Tooltip>
                          </div>

                          <div className="mt-3">
                            <div className="mt-1 text-xs text-muted-foreground leading-relaxed">
                              {entry.description}
                            </div>
                            {isStorageSourceType(entry.type) && (
                              <div className="mt-2 flex items-center gap-1.5 text-xs font-medium">
                                <Database className="size-3.5" aria-hidden />
                                {text.keepsResults}
                              </div>
                            )}
                          </div>
                        </Card>
                      );

                      if (entry.href) {
                        return (
                          <a
                            key={entry.type}
                            href={entry.href}
                            className={sharedClassName}
                            data-testid={`source-type-${entry.type}`}
                          >
                            {innerContent}
                          </a>
                        );
                      }

                      return (
                        <button
                          key={entry.type}
                          type="button"
                          onClick={() => onSelect?.(entry.type)}
                          className={sharedClassName}
                          data-testid={`source-type-${entry.type}`}
                        >
                          {innerContent}
                        </button>
                      );
                    })}
                  </CardContent>
                </section>
              </Card>
            );
          })}
        </div>
      )}
    </div>
  );
}
