"use client";

import { Plus, X } from "lucide-react";
import { Button } from "@workspace/ui/components";
import { useTranslation } from "@/hooks/use-translation";
import type { SemanticPortDto } from "@/lib/product-metrics";
import { OptionPicker } from "./column-picker";

/** A chip with a cross: one picked thing. */
export function PickedChip({
  children,
  name,
  onRemove,
  testId,
}: {
  children: React.ReactNode;
  /** What the cross removes, for screen readers. */
  name: string;
  onRemove: () => void;
  testId?: string;
}) {
  const { t } = useTranslation();
  return (
    <span
      className="inline-flex h-8 max-w-full items-center gap-1 rounded-[4px] border-2 border-border bg-card pl-2 pr-1 text-sm"
      data-testid={testId}
    >
      {children}
      <button
        type="button"
        onClick={onRemove}
        className="cursor-pointer rounded-xs p-0.5 text-muted-foreground hover:bg-muted hover:text-foreground"
        aria-label={t("dataProducts.metrics.try.remove", { name })}
      >
        <X className="size-3.5" aria-hidden />
      </button>
    </span>
  );
}

/** The columns that identify one row of a table. */
export function KeyField({
  table,
  value,
  onChange,
}: {
  table: SemanticPortDto;
  value: readonly string[];
  onChange: (columns: string[]) => void;
}) {
  const { t } = useTranslation();
  return (
    <div
      className="flex flex-wrap items-center gap-1.5"
      data-testid={`metric-key-${table.name}`}
    >
      {value.map((column) => (
        <PickedChip
          key={column}
          name={column}
          onRemove={() => onChange(value.filter((one) => one !== column))}
        >
          <code className="truncate text-xs">{column}</code>
        </PickedChip>
      ))}
      <OptionPicker
        options={table.columns
          .filter((column) => !value.includes(column.name))
          .map((column) => ({ value: column.name, label: column.name }))}
        onPick={(column) => onChange([...value, column])}
        searchLabel={t("dataProducts.metrics.editor.chooseColumn")}
      >
        <Button
          type="button"
          size="icon"
          variant="outline"
          className="size-8"
          aria-label={t("dataProducts.metrics.editor.chooseColumn")}
          data-testid={`metric-key-add-${table.name}`}
        >
          <Plus className="size-4" aria-hidden />
        </Button>
      </OptionPicker>
    </div>
  );
}
