"use client";

import * as React from "react";
import Link from "next/link";
import { Plus, X } from "lucide-react";
import { api, type CaseDependentDto } from "@workspace/api-client";
import { Button } from "@workspace/ui/components/button";
import { AffectedRow, affectedIcon, useAffectedText } from "@/components/incidents/affected";
import { AffectedSearchList } from "@/components/incidents/affected-picker";
import { useTranslation } from "@/hooks/use-translation";
import { affectedPath } from "@/lib/incidents";
import { useNsPath } from "@/lib/ns-path";
import { useBoard, useBoardStore, useUiStore } from "../store/board-context";
import { removeSubject } from "../store/commands";
import { useAffectedItems, usePlaceAffected } from "../hooks/use-place-affected";
import { SectionHeading } from "./section-heading";

/** The incident file's list of what is affected, with a way to add and remove. */
export function AffectedSection({ caseId, readOnly }: { caseId: string; readOnly: boolean }) {
  const { t } = useTranslation();
  const store = useBoardStore();
  const ui = useUiStore();
  const items = useBoard((s) => s.items);
  const affected = useBoard((s) => s.affected);
  const [adding, setAdding] = React.useState(false);
  const place = usePlaceAffected();
  const there = useAffectedItems();
  const rows = [...affected].filter(([itemId]) => items.has(itemId));

  return (
    <section className="space-y-2" data-testid="case-file-affected">
      <SectionHeading
        aside={
          !readOnly && (
            <Button
              variant="outline"
              size="sm"
              className="h-7 gap-1 text-xs"
              aria-expanded={adding}
              onClick={() => setAdding((open) => !open)}
              data-testid="case-file-affected-add"
            >
              {adding ? <X className="size-3" /> : <Plus className="size-3" />}
              {adding ? t("common.close") : t("incidents.add")}
            </Button>
          )
        }
      >
        {t("incidents.affected")}
      </SectionHeading>
      {rows.length === 0 && !adding && <p className="text-xs text-muted-foreground">{t("incidents.nothingAffected")}</p>}
      <ul className="space-y-2">
        {rows.map(([itemId, object]) => (
          <li key={itemId}>
            <AffectedRow
              affected={object}
              onOpen={() => ui.getState().openDrawer("details", { details: { itemId } })}
              actions={
                !readOnly && (
                  <button
                    type="button"
                    className="inline-flex size-7 shrink-0 items-center justify-center rounded-[4px] text-muted-foreground hover:bg-muted hover:text-foreground"
                    title={t("incidents.remove")}
                    aria-label={`${t("incidents.remove")}: ${object.name}`}
                    onClick={() => {
                      const item = store.getState().items.get(itemId);
                      if (item) store.getState().run(removeSubject(item, object));
                    }}
                  >
                    <X className="size-3.5" aria-hidden />
                  </button>
                )
              }
            />
          </li>
        ))}
      </ul>
      {adding && <AffectedSearchList exclude={new Set(there.keys())} onPick={place} />}
      <BuiltOnIt
        caseId={caseId}
        // Read again when something is added, removed, or changes its state.
        version={rows.map(([itemId, object]) => `${itemId}:${object.state}`).join()}
        onAdd={readOnly ? undefined : place}
      />
    </section>
  );
}

/** The most rows to show before "+3 more": enough to see who has to be told. */
const SHOWN = 8;

/**
 * What uses something that still fails and is not on the incident: it has no
 * signal of its own yet, or never will, such as a Data Product read live.
 */
function BuiltOnIt({
  caseId,
  version,
  onAdd,
}: {
  caseId: string;
  version: string;
  onAdd?: ReturnType<typeof usePlaceAffected>;
}) {
  const { t } = useTranslation();
  const text = useAffectedText();
  const nsPath = useNsPath();
  const [found, setFound] = React.useState<CaseDependentDto[]>([]);
  const [all, setAll] = React.useState(false);
  React.useEffect(() => {
    let alive = true;
    api.cases
      .casesControllerDependents({ id: caseId })
      .then((rows) => alive && setFound(rows))
      // The incident is complete without it.
      .catch(() => alive && setFound([]));
    return () => {
      alive = false;
    };
  }, [caseId, version]);
  if (found.length === 0) return null;
  const rows = all ? found : found.slice(0, SHOWN);
  return (
    <div className="space-y-2 border-t-2 border-border pt-3" data-testid="case-file-built-on">
      <p className="text-xs text-muted-foreground">{t("incidents.builtOn.hint")}</p>
      <ul className="space-y-2">
        {rows.map((row) => {
          const Icon = affectedIcon(row);
          return (
            <li key={`${row.type}:${row.id}`} className="flex items-center gap-2" data-testid="built-on-row">
              <Icon className="size-4 shrink-0 text-muted-foreground" aria-label={text.kind(row.type)} />
              <div className="min-w-0 flex-1">
                <Link href={nsPath(affectedPath(row))} className="block truncate text-sm font-medium hover:underline">
                  {row.name}
                </Link>
                <p className="truncate text-[11px] text-muted-foreground">
                  {t("incidents.builtOn.on", { name: row.onName })}
                </p>
              </div>
              {onAdd && (
                <button
                  type="button"
                  className="inline-flex size-7 shrink-0 items-center justify-center rounded-[4px] text-muted-foreground hover:bg-muted hover:text-foreground"
                  title={t("incidents.builtOn.add")}
                  aria-label={`${t("incidents.builtOn.add")}: ${row.name}`}
                  onClick={() => onAdd({ type: row.type, id: row.id, name: row.name, sourceType: null })}
                >
                  <Plus className="size-3.5" aria-hidden />
                </button>
              )}
            </li>
          );
        })}
      </ul>
      {rows.length < found.length && (
        <Button variant="ghost" size="sm" className="h-7 text-xs" onClick={() => setAll(true)}>
          {t("incidents.andMore", { count: found.length - rows.length })}
        </Button>
      )}
    </div>
  );
}
