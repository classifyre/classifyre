"use client";

import * as React from "react";
import { Button } from "@workspace/ui/components/button";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@workspace/ui/components/dialog";
import { SqlEditor } from "@/components/data-query/sql-editor";
import { useTranslation } from "@/hooks/use-translation";
import type { QueryCatalog } from "@/lib/data-query";
import type { ResultTableChoice } from "../types";

/**
 * One SQL expression for a result column, e.g. `d.amount_eur * 0.2`. The
 * tables on the canvas are listed with their aliases, as the formula uses
 * them.
 */
export function ResultFormulaDialog({
  name,
  initial,
  tables,
  catalog,
  open,
  onOpenChange,
  onSave,
}: {
  name: string;
  initial: string;
  tables: ResultTableChoice[];
  catalog: QueryCatalog | null;
  open: boolean;
  onOpenChange: (open: boolean) => void;
  onSave: (formula: string) => void;
}) {
  const { t } = useTranslation();
  const [value, setValue] = React.useState(initial);
  React.useEffect(() => {
    if (open) setValue(initial);
  }, [open, initial]);
  const formula = value.trim().replace(/;+\s*$/, "");
  const save = () => {
    if (!formula) return;
    onSave(formula);
    onOpenChange(false);
  };

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="sm:max-w-xl" data-testid="vs-result-formula">
        <DialogHeader>
          <DialogTitle>
            {t("visualSchema.result.formula.title", { name })}
          </DialogTitle>
          <DialogDescription>{t("visualSchema.result.formula.hint")}</DialogDescription>
        </DialogHeader>
        <SqlEditor
          value={value}
          onChange={setValue}
          onRun={save}
          catalog={catalog}
          height={120}
          path={`result-formula-${name}.sql`}
        />
        {tables.length > 0 && (
          <div className="flex flex-wrap items-center gap-1 text-[11px] text-muted-foreground">
            <span>{t("visualSchema.result.formula.aliases")}</span>
            {tables.map((table) => (
              <button
                key={table.id}
                type="button"
                title={table.columns.map((c) => c.name).join(", ")}
                onClick={() => setValue((v) => `${v}${v && !v.endsWith(" ") ? " " : ""}${table.alias}.`)}
                className="rounded-xs border border-border px-1.5 py-px font-mono text-[10px] text-foreground hover:bg-muted"
              >
                {table.alias}
              </button>
            ))}
          </div>
        )}
        <DialogFooter>
          <Button type="button" variant="outline" onClick={() => onOpenChange(false)}>
            {t("common.cancel")}
          </Button>
          <Button type="button" onClick={save} disabled={!formula}>
            {t("common.save")}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
