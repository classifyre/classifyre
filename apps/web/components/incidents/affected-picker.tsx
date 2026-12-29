"use client";

import * as React from "react";
import { Loader2, Search } from "lucide-react";
import { api } from "@workspace/api-client";
import { Checkbox } from "@workspace/ui/components/checkbox";
import { Input } from "@workspace/ui/components/input";
import { useTranslation } from "@/hooks/use-translation";
import { affectedKey, type AffectedRef } from "@/lib/incidents";
import { affectedIcon, useAffectedText } from "./affected";

export interface AffectedOption extends AffectedRef {
  name: string;
  sourceType: string | null;
}

/** Their own objects stand for these; the source behind them is never shown. */
const HIDDEN_SOURCES = new Set(["WORKFLOW", "DATA_PRODUCT"]);

type Named = { id?: string; name?: string | null; type?: string };

/**
 * The sources, workflows and Data Products the reader may see, by name. A
 * kind they have no access to is simply not offered.
 */
export function useAffectedOptions(enabled = true): AffectedOption[] | null {
  const [options, setOptions] = React.useState<AffectedOption[] | null>(null);
  React.useEffect(() => {
    if (!enabled) return;
    let alive = true;
    const read = async (type: AffectedRef["type"], list: Promise<unknown>): Promise<AffectedOption[]> => {
      const rows = await list.catch(() => []);
      return ((rows ?? []) as Named[])
        .filter((row): row is Named & { id: string } => !!row.id && !(type === "source" && HIDDEN_SOURCES.has(row.type ?? "")))
        .map((row) => ({
          type,
          id: row.id,
          name: row.name || row.id,
          sourceType: type === "source" ? (row.type ?? null) : null,
        }));
    };
    void Promise.all([
      read("source", api.sources.sourcesControllerListSources()),
      read("workflow", api.workflows.workflowsControllerList()),
      read("data_product", api.dataProducts.dataProductsControllerList({})),
    ]).then((lists) => {
      if (alive) setOptions(lists.flat().sort((a, b) => a.name.localeCompare(b.name)));
    });
    return () => {
      alive = false;
    };
  }, [enabled]);
  return options;
}

export function matchAffected(options: readonly AffectedOption[], query: string): AffectedOption[] {
  const words = query.trim().toLowerCase().split(/\s+/).filter(Boolean);
  return options.filter((o) => words.every((w) => o.name.toLowerCase().includes(w)));
}

/** Search by name and click to add, one at a time. */
export function AffectedSearchList({
  exclude,
  onPick,
}: {
  /** Already on the incident. */
  exclude: ReadonlySet<string>;
  onPick: (option: AffectedOption) => void;
}) {
  return (
    <SearchableObjects exclude={exclude}>
      {(option, label) => (
        <button
          type="button"
          onClick={() => onPick(option)}
          className="flex w-full items-center gap-2 rounded-[3px] px-2 py-1.5 text-left text-sm hover:bg-muted"
        >
          {label}
        </button>
      )}
    </SearchableObjects>
  );
}

/** Tick what an incident affects. What is ticked stays on top while searching. */
export function AffectedPicker({
  value,
  onChange,
}: {
  value: AffectedRef[];
  onChange: (value: AffectedRef[]) => void;
}) {
  const chosen = new Set(value.map(affectedKey));
  const toggle = (option: AffectedOption) => {
    const key = affectedKey(option);
    onChange(
      chosen.has(key)
        ? value.filter((v) => affectedKey(v) !== key)
        : [...value, { type: option.type, id: option.id }],
    );
  };
  return (
    <SearchableObjects pinned={chosen}>
      {(option, label) => (
        <label className="flex cursor-pointer items-center gap-2 rounded-[3px] px-2 py-1.5 text-sm hover:bg-muted">
          <Checkbox checked={chosen.has(affectedKey(option))} onCheckedChange={() => toggle(option)} />
          {label}
        </label>
      )}
    </SearchableObjects>
  );
}

const NONE: ReadonlySet<string> = new Set();
/** Typing narrows the list; nobody scrolls through more than this. */
const SHOWN = 50;

function SearchableObjects({
  exclude = NONE,
  pinned = NONE,
  children,
}: {
  exclude?: ReadonlySet<string>;
  /** Shown first, whatever is searched for. */
  pinned?: ReadonlySet<string>;
  children: (option: AffectedOption, label: React.ReactNode) => React.ReactNode;
}) {
  const { t } = useTranslation();
  const text = useAffectedText();
  const options = useAffectedOptions();
  const [query, setQuery] = React.useState("");
  const offered = (options ?? []).filter((o) => !exclude.has(affectedKey(o)));
  const shown = [
    ...offered.filter((o) => pinned.has(affectedKey(o))),
    ...matchAffected(offered, query)
      .filter((o) => !pinned.has(affectedKey(o)))
      .slice(0, SHOWN),
  ];

  return (
    <div className="space-y-2" data-testid="affected-picker">
      <div className="relative">
        <Search className="pointer-events-none absolute top-1/2 left-2 size-3.5 -translate-y-1/2 text-muted-foreground" aria-hidden />
        <Input
          value={query}
          onChange={(e) => setQuery(e.target.value)}
          onKeyDown={(e) => {
            e.stopPropagation();
            // Inside a form, Enter would send it.
            if (e.key === "Enter") e.preventDefault();
          }}
          placeholder={t("incidents.pick.placeholder")}
          aria-label={t("incidents.pick.placeholder")}
          className="h-9 pl-7 text-sm"
        />
      </div>
      <ul className="max-h-56 space-y-0.5 overflow-y-auto rounded-[4px] border-2 border-border p-1">
        {options === null ? (
          <li className="flex items-center gap-2 px-2 py-2 text-xs text-muted-foreground">
            <Loader2 className="size-3 animate-spin" aria-hidden /> {t("common.loading")}
          </li>
        ) : shown.length === 0 ? (
          <li className="px-2 py-2 text-xs text-muted-foreground">{t("incidents.pick.none")}</li>
        ) : (
          shown.map((option) => {
            const Icon = affectedIcon(option);
            return (
              <li key={affectedKey(option)} data-testid="affected-option">
                {children(
                  option,
                  <>
                    <Icon className="size-4 shrink-0 text-muted-foreground" aria-hidden />
                    <span className="min-w-0 flex-1 truncate" title={option.name}>
                      {option.name}
                    </span>
                    <span className="shrink-0 text-[11px] text-muted-foreground">{text.kind(option.type)}</span>
                  </>,
                )}
              </li>
            );
          })
        )}
      </ul>
    </div>
  );
}
