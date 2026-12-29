"use client";

import * as React from "react";
import { Plus, X } from "lucide-react";
import { Button } from "@workspace/ui/components/button";
import { AffectedRow } from "@/components/incidents/affected";
import { AffectedSearchList } from "@/components/incidents/affected-picker";
import { useTranslation } from "@/hooks/use-translation";
import { useBoard, useBoardStore, useUiStore } from "../store/board-context";
import { removeSubject } from "../store/commands";
import { useAffectedItems, usePlaceAffected } from "../hooks/use-place-affected";
import { SectionHeading } from "./section-heading";

/** The incident file's list of what is affected, with a way to add and remove. */
export function AffectedSection({ readOnly }: { readOnly: boolean }) {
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
    </section>
  );
}
